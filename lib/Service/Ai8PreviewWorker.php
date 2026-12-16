<?php

declare(strict_types=1);

namespace OCA\ThreeDViewer\Service;

use OCP\Files\File;
use OCP\IConfig;

/**
 * File-only interface to an isolated Ghostscript worker. Never executes PostScript
 * in Nextcloud's process/container and never passes the original storage path.
 */
class Ai8PreviewWorker
{
    public const MAX_INPUT = 33554432;

    /** @psalm-suppress PossiblyUnusedMethod Constructed by Nextcloud DI */
    public function __construct(private readonly IConfig $config)
    {
    }

    private function spool(): string
    {
        return $this->config->getAppValue('threedviewer', 'ai8_preview_spool', '');
    }

    public function isReady(): bool
    {
        $path = $this->spool();
        if ($path === '' || !is_dir($path) || !is_writable($path)) {
            return false;
        }
        $heartbeat = $path . '/ready';
        clearstatcache(true, $heartbeat);
        $updated = is_file($heartbeat) ? filemtime($heartbeat) : false;

        return $updated !== false && time() - $updated < 30;
    }

    public function background(): string
    {
        return $this->config->getAppValue('threedviewer', 'ai8_preview_background', 'transparent') === 'white'
            ? 'white' : 'transparent';
    }

    public function render(File $file): ?string
    {
        if (!$this->isReady() || $file->getSize() <= 0 || $file->getSize() > self::MAX_INPUT) {
            return null;
        }
        $path = $this->spool();
        $lock = fopen($path . '/render.lock', 'c');
        if ($lock === false) {
            return null;
        }
        // Folder views request several previews simultaneously. Do not return
        // a MIME fallback merely because another request is rendering.
        // Bound the queue wait and the total request time; only one input is
        // staged at any time, preserving the worker's resource limits.
        $started = hrtime(true);
        $lockDeadline = $started + 15000000000;
        while (!flock($lock, LOCK_EX | LOCK_NB)) {
            if (hrtime(true) >= $lockDeadline) {
                fclose($lock);

                return null;
            }
            usleep(100000);
        }
        $id = bin2hex(random_bytes(16)) . '-' . $this->background();
        $temp = $path . '/' . $id . '.part';
        $request = $path . '/' . $id . '.ps';
        $result = $path . '/' . $id . '.png';
        $error = $path . '/' . $id . '.error';

        try {
            $input = $file->fopen('r');
            if (!is_resource($input)) {
                return null;
            }

            try {
                $output = fopen($temp, 'xb');
                if ($output === false) {
                    return null;
                }

                try {
                    chmod($temp, 0600);
                    $copied = stream_copy_to_stream($input, $output, self::MAX_INPUT + 1);
                } finally {
                    fclose($output);
                }
            } finally {
                fclose($input);
            }
            if ($copied === false || $copied <= 0 || $copied > self::MAX_INPUT || !rename($temp, $request)) {
                return null;
            }
            $deadline = min(hrtime(true) + 20000000000, $started + 25000000000);
            do {
                clearstatcache(true, $result);
                clearstatcache(true, $error);
                if (is_file($result)) {
                    $bytes = file_get_contents($result, false, null, 0, ThumbnailService::MAX_BYTES + 1);

                    return is_string($bytes) && strlen($bytes) <= ThumbnailService::MAX_BYTES ? $bytes : null;
                }
                if (is_file($error)) {
                    return null;
                }
                usleep(100000);
            } while (hrtime(true) < $deadline);

            return null;
        } finally {
            foreach ([$temp, $request, $result, $error] as $entry) {
                if (is_file($entry)) {
                    @unlink($entry);
                }
            }
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }
}
