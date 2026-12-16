<?php

declare(strict_types=1);

namespace OCA\ThreeDViewer\Preview;

use OCA\ThreeDViewer\Service\Ai8PreviewWorker;
use OCA\ThreeDViewer\Service\ThumbnailService;
use OCP\Files\File;
use OCP\Files\FileInfo;
use OCP\IImage;
use OCP\Preview\IProviderV2;
use Psr\Log\LoggerInterface;

/** AI8/EPS thumbnails are independent of the interactive 3D model formats. */
class Ai8PreviewProvider implements IProviderV2
{
    public const MIME_REGEX = '/^application\/(postscript|illustrator|x-illustrator|x-ai8|eps|x-eps)$/i';

    /** @psalm-suppress PossiblyUnusedMethod Constructed by Nextcloud DI */
    public function __construct(
        private readonly Ai8PreviewWorker $worker,
        private readonly ThumbnailService $thumbnails,
        private readonly LoggerInterface $logger,
    ) {
    }

    public function getMimeType(): string
    {
        return self::MIME_REGEX;
    }

    private function supports(FileInfo $file): bool
    {
        return in_array(strtolower(pathinfo($file->getName(), PATHINFO_EXTENSION)), ['ai', 'ai8', 'eps'], true)
            && $file->getSize() > 0 && $file->getSize() <= Ai8PreviewWorker::MAX_INPUT;
    }

    private function key(FileInfo $file): string
    {
        return $file->getEtag() . ':ai8-v1:' . $this->worker->background();
    }

    public function isAvailable(FileInfo $file): bool
    {
        $id = $file->getId();
        if (!$this->supports($file) || $id === null || $id <= 0 || $file->getEtag() === '') {
            return false;
        }

        try {
            return $this->thumbnails->has($id, $this->key($file)) || $this->worker->isReady();
        } catch (\Throwable $e) {
            return false;
        }
    }

    public function getThumbnail(File $file, int $maxX, int $maxY): ?IImage
    {
        if (!$this->supports($file) || $file->getId() <= 0 || $file->getEtag() === '' || $maxX < 1 || $maxY < 1) {
            return null;
        }

        try {
            $id = $file->getId();
            $etag = $file->getEtag();
            $key = $this->key($file);
            $bytes = $this->thumbnails->get($id, $key);
            $generated = $bytes === null;
            if ($generated) {
                $bytes = $this->worker->render($file);
            }
            if ($bytes === null || $etag !== $file->getEtag()) {
                return null;
            }
            $info = @getimagesizefromstring($bytes);
            if ($info === false || $info[2] !== IMAGETYPE_PNG || $info[0] !== 512 || $info[1] !== 512) {
                return null;
            }
            $image = $this->createImage($bytes);
            if ($image === null) {
                return null;
            }
            if ($generated) {
                $this->thumbnails->store($id, $key, $bytes);
            }
            if ($image->width() > $maxX || $image->height() > $maxY) {
                $image->resize(min($maxX, $maxY));
            }

            return $image;
        } catch (\Throwable $e) {
            $this->logger->warning('AI8 preview unavailable', ['exception' => $e]);

            return null;
        }
    }

    /**
     * OCP\Image extends the server-only OC\Image which is absent from OCP stubs.
     * @psalm-suppress MissingDependency
     * @psalm-suppress MixedAssignment
     */
    protected function createImage(string $data): ?IImage
    {
        /** @var IImage $image */
        $image = new \OCP\Image();

        return $image->loadFromData($data) ? $image : null;
    }
}
