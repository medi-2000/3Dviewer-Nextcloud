<?php

declare(strict_types=1);

namespace OCA\ThreeDViewer\Tests\Unit\Settings;

use OCA\ThreeDViewer\Service\EmbedOrigins;
use OCA\ThreeDViewer\Service\ThumbnailCamera;
use OCA\ThreeDViewer\Settings\Admin;
use OCP\AppFramework\Services\IInitialState;
use PHPUnit\Framework\TestCase;

class AdminTest extends TestCase
{
    public function testProvidesTheListAndRendersTheForm(): void
    {
        $origins = $this->createMock(EmbedOrigins::class);
        $origins->method('list')->willReturn(['https://shop.example']);
        $state = $this->createMock(IInitialState::class);
        $initial = [];
        $state->expects($this->exactly(2))->method('provideInitialState')->willReturnCallback(
            static function (string $key, mixed $value) use (&$initial): void { $initial[$key] = $value; }
        );
        $camera = $this->createMock(ThumbnailCamera::class);
        $camera->method('current')->willReturn(['view' => 'top']);

        $form = (new Admin($state, $origins, $camera))->getForm();
        $this->assertSame(['origins' => ['https://shop.example']], $initial['embed-admin']);
        $this->assertSame(['view' => 'top'], $initial['thumbnail-camera']);

        $this->assertSame('settings-admin', $form->getTemplateName());
        $this->assertSame('threedviewer', $form->getApp());
    }

    public function testBelongsToTheAppSection(): void
    {
        $admin = new Admin($this->createMock(IInitialState::class), $this->createMock(EmbedOrigins::class), $this->createMock(ThumbnailCamera::class));

        $this->assertSame('threedviewer', $admin->getSection());
    }
}
