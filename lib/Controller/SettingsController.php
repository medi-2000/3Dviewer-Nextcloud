<?php

declare(strict_types=1);

namespace OCA\ThreeDViewer\Controller;

use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IConfig;
use OCP\IRequest;
use OCP\IUserSession;

class SettingsController extends Controller
{
    public function __construct(
        string $appName,
        IRequest $request,
        private IConfig $config,
        private IUserSession $userSession,
    ) {
        parent::__construct($appName, $request);
    }

    /**
     * @return DataResponse<string, mixed>
     */
    #[NoAdminRequired]
    public function getSettings(): DataResponse
    {
        $userId = $this->userSession->getUser()->getUID();
        // Retrieve all saved user settings
        // We'll prefix them to avoid collisions if necessary, or just use app keys
        // For now, let's assume we store them as a JSON string for complex objects or individual keys
        // But simpler to just return what we have saved.

        // List of keys we support saving (matching viewer-config.js structure flattened or top-level)
        // For simplicity, let's allow saving the whole config as a JSON blob 'user_preferences'
        $userPreferences = $this->config->getUserValue($userId, $this->appName, 'user_preferences', '{}');

        return new DataResponse([
            'settings' => json_decode($userPreferences, true) ?: [],
        ]);
    }

    /**
     * @return DataResponse<string, mixed>
     */
    #[NoAdminRequired]
    public function saveSettings(): DataResponse
    {
        $userId = $this->userSession->getUser()->getUID();
        $settings = $this->request->getParam('settings');

        // If settings param is missing or null, default to empty array
        if ($settings === null) {
            $settings = [];
        }

        // Ensure settings is an array
        if (!is_array($settings)) {
            $settings = [];
        }

        // Save the entire settings object as a JSON string
        // This allows us to support the full nested structure of viewer-config.js
        $this->config->setUserValue($userId, $this->appName, 'user_preferences', json_encode($settings));

        return new DataResponse([]);
    }

    /**
     * Read the shared print thumbnail appearance; it is not a user preference.
     * @psalm-suppress MixedAssignment JSON is untrusted until checked below.
     */
    #[NoAdminRequired]
    #[FrontpageRoute(verb: 'GET', url: '/print-appearance')]
    public function getPrintAppearance(): DataResponse
    {
        $raw = json_decode($this->config->getAppValue($this->appName, 'print_appearance', '{}'), true);

        return new DataResponse(['appearance' => $this->normalizePrintAppearance(is_array($raw) ? $raw : [])]);
    }

    /** Only administrators can change the appearance shared by all users. */
    #[FrontpageRoute(verb: 'PUT', url: '/print-appearance')]
    public function savePrintAppearance(): DataResponse
    {
        $raw = $this->request->getParam('appearance');
        if (!is_array($raw)) {
            return new DataResponse(['error' => 'Invalid appearance'], 400);
        }
        $appearance = $this->normalizePrintAppearance($raw);
        $this->config->setAppValue($this->appName, 'print_appearance', json_encode($appearance));

        return new DataResponse(['appearance' => $appearance]);
    }

    /**
     * @param array<array-key, mixed> $raw
     * @return array<string, int|string>
     * @psalm-suppress MixedAssignment Each untrusted field is validated before use.
     */
    private function normalizePrintAppearance(array $raw): array
    {
        $view = $raw['view'] ?? null;
        $color = $raw['color'] ?? null;
        $background = $raw['background'] ?? null;
        $number = static function (string $key, int $min, int $max, int $default) use ($raw): int {
            $value = $raw[$key] ?? null;

            return is_int($value) && $value >= $min && $value <= $max ? $value : $default;
        };
        $isColor = static fn (mixed $value): bool => is_string($value) && preg_match('/^#[0-9a-f]{6}$/iD', $value) === 1;

        return [
            'view' => in_array($view, ['top', 'isometric', 'front', 'right'], true) ? (string) $view : 'top',
            'color' => $isColor($color) ? (string) $color : '#69b5dc',
            'background' => $isColor($background) || $background === 'transparent' ? (string) $background : 'transparent',
            'light' => $number('light', 50, 200, 100),
            'relief' => $number('relief', 0, 200, 100),
            'padding' => $number('padding', 2, 20, 5),
        ];
    }

    /**
     * Reset settings to default.
     * @return DataResponse<string, mixed>
     */
    #[NoAdminRequired]
    public function resetSettings(): DataResponse
    {
        $userId = $this->userSession->getUser()->getUID();
        $this->config->deleteUserValue($userId, $this->appName, 'user_preferences');

        return new DataResponse([]);
    }
}
