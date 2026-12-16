<?php

declare(strict_types=1);

namespace OCA\ThreeDViewer\Tests\Unit\Preview;

use OCA\ThreeDViewer\Preview\Ai8PreviewProvider;
use OCA\ThreeDViewer\Service\Ai8PreviewWorker;
use OCA\ThreeDViewer\Service\ThumbnailService;
use OCA\ThreeDViewer\Service\ThumbnailStoreResult;
use OCP\Files\File;
use OCP\IImage;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

/**
 * PHPUnit is installed in its own composer-bin environment, not the Psalm one.
 * @psalm-suppress UndefinedClass
 * @psalm-suppress UnusedClass
 */
class Ai8PreviewProviderTest extends TestCase
{
    private function file(string $name): File
    {
        $file = $this->createMock(File::class);
        $file->method('getName')->willReturn($name);
        $file->method('getSize')->willReturn(100);
        $file->method('getId')->willReturn(42);
        $file->method('getEtag')->willReturn('etag');

        return $file;
    }

    private function png(): string
    {
        $chunk = static function (string $type, string $data): string {
            return pack('N', strlen($data)) . $type . $data . pack('N', crc32($type . $data));
        };
        $header = pack('NNCCCCC', 512, 512, 8, 6, 0, 0, 0);
        $raw = str_repeat("\0", 512 * (512 * 4 + 1));

        return "\x89PNG\r\n\x1a\n" . $chunk('IHDR', $header) . $chunk('IDAT', gzcompress($raw)) . $chunk('IEND', '');
    }

    public function testCachedVersionDoesNotRenderAgain(): void
    {
        $worker = $this->createMock(Ai8PreviewWorker::class);
        $worker->method('background')->willReturn('transparent');
        $worker->expects($this->never())->method('render');
        $cache = $this->createMock(ThumbnailService::class);
        $cache->expects($this->once())->method('get')->with(42, 'etag:ai8-v1:transparent')->willReturn($this->png());
        $cache->expects($this->never())->method('store');
        $image = $this->createMock(IImage::class);
        $image->method('width')->willReturn(512);
        $image->method('height')->willReturn(512);
        $image->expects($this->once())->method('resize')->with(128);
        $provider = $this->getMockBuilder(Ai8PreviewProvider::class)
            ->setConstructorArgs([$worker, $cache, new NullLogger()])
            ->onlyMethods(['createImage'])->getMock();
        $provider->method('createImage')->willReturn($image);
        self::assertSame($image, $provider->getThumbnail($this->file('cutter.ai8'), 128, 256));
    }

    public function testUncachedVersionIsStored(): void
    {
        $file = $this->file('cutter.ai');
        $png = $this->png();
        $worker = $this->createMock(Ai8PreviewWorker::class);
        $worker->method('background')->willReturn('white');
        $worker->expects($this->once())->method('render')->with($file)->willReturn($png);
        $cache = $this->createMock(ThumbnailService::class);
        $cache->method('get')->willReturn(null);
        $cache->expects($this->once())->method('store')->with(42, 'etag:ai8-v1:white', $png)->willReturn(ThumbnailStoreResult::Stored);
        $image = $this->createMock(IImage::class);
        $provider = $this->getMockBuilder(Ai8PreviewProvider::class)
            ->setConstructorArgs([$worker, $cache, new NullLogger()])
            ->onlyMethods(['createImage'])->getMock();
        $provider->method('createImage')->willReturn($image);
        self::assertSame($image, $provider->getThumbnail($file, 512, 512));
        self::assertFalse($provider->isAvailable($this->file('not-an-ai.txt')));
    }
}
