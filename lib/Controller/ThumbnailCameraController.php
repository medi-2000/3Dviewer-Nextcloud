<?php

declare(strict_types=1);

namespace OCA\ThreeDViewer\Controller;

use OCA\ThreeDViewer\Service\ThumbnailCamera;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;

/** Admin-only, with the normal Nextcloud CSRF check. */
class ThumbnailCameraController extends Controller
{
    public function __construct(string $appName, IRequest $request, private readonly ThumbnailCamera $camera)
    {
        parent::__construct($appName, $request);
    }

    #[FrontpageRoute(verb: 'PUT', url: '/admin/thumbnail-camera')]
    public function update(mixed $view = null, mixed $projection = null, mixed $regenerate = false): JSONResponse
    {
        try {
            return new JSONResponse($this->camera->save($view, $projection, $regenerate));
        } catch (\InvalidArgumentException $error) {
            return new JSONResponse(['error' => $error->getMessage()], Http::STATUS_BAD_REQUEST);
        }
    }
}
