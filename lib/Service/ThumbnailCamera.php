<?php

declare(strict_types=1);

namespace OCA\ThreeDViewer\Service;

use OCA\ThreeDViewer\AppInfo\Application;
use OCP\IAppConfig;

/** One server-wide profile because the PNG is shared by every reader of the file. */
class ThumbnailCamera
{
    public const KEY = 'thumbnail_camera';
    private const VIEWS = ['angled', 'top', 'bottom', 'front', 'back', 'left', 'right'];
    private const PROJECTIONS = ['perspective', 'orthographic'];
    private const DEFAULTS = ['view' => 'angled', 'projection' => 'perspective', 'revision' => '', 'previous' => ''];

    private ?array $profile = null;

    public function __construct(private readonly IAppConfig $config)
    {
    }

    private function valid(mixed $view, mixed $projection): bool
    {
        return in_array($view, self::VIEWS, true) && in_array($projection, self::PROJECTIONS, true);
    }

    /** @return array{view:string,projection:string,revision:string,previous:string} */
    public function current(): array
    {
        if ($this->profile !== null) {
            return $this->profile;
        }
        $stored = $this->config->getValueArray(Application::APP_ID, self::KEY);
        if (!$this->valid($stored['view'] ?? null, $stored['projection'] ?? null)
            || !is_string($stored['revision'] ?? null) || !preg_match('/^[0-9a-f]{16}$/D', $stored['revision'])) {
            return $this->profile = self::DEFAULTS;
        }
        $previous = $stored['previous'] ?? '';
        return $this->profile = [
            'view' => $stored['view'],
            'projection' => $stored['projection'],
            'revision' => $stored['revision'],
            'previous' => is_string($previous) && preg_match('/^[0-9a-f]{16}$/D', $previous) ? $previous : '',
        ];
    }

    /** Saving the same values leaves existing renders alone unless explicitly requested. */
    public function save(mixed $view, mixed $projection, mixed $regenerate = false): array
    {
        if (!$this->valid($view, $projection) || !is_bool($regenerate)) {
            throw new \InvalidArgumentException('Invalid thumbnail camera settings');
        }
        $old = $this->current();
        if (!$regenerate && $old['view'] === $view && $old['projection'] === $projection) {
            return $old;
        }
        $next = [
            'view' => $view,
            'projection' => $projection,
            'revision' => bin2hex(random_bytes(8)),
            'previous' => $old['revision'],
        ];
        $this->config->setValueArray(Application::APP_ID, self::KEY, $next);
        return $this->profile = $next;
    }
}
