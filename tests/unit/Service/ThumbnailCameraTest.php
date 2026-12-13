<?php

declare(strict_types=1);

namespace OCA\ThreeDViewer\Tests\Unit\Service;

use OCA\ThreeDViewer\Controller\ThumbnailCameraController;
use OCA\ThreeDViewer\Service\ThumbnailCamera;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\IAppConfig;
use OCP\IRequest;
use PHPUnit\Framework\TestCase;

class ThumbnailCameraTest extends TestCase
{
    public function testDefaultIsLegacyAndOnlyChangesAndRegenerationRotateTheKey(): void
    {
        $config = $this->createMock(IAppConfig::class);
        $config->method('getValueArray')->willReturn([]);
        $config->expects($this->exactly(2))->method('setValueArray')->willReturn(true);
        $camera = new ThumbnailCamera($config);
        $this->assertSame('', $camera->current()['revision']);
        $this->assertSame('angled', $camera->current()['view']);
        $this->assertSame('perspective', $camera->current()['projection']);
        $one = $camera->save('top', 'orthographic');
        $this->assertMatchesRegularExpression('/^[a-f0-9]{16}$/', $one['revision']);
        $this->assertSame($one, $camera->save('top', 'orthographic'));
        $two = $camera->save('top', 'orthographic', true);
        $this->assertNotSame($one['revision'], $two['revision']);
        $this->assertSame($one['revision'], $two['previous']);
    }

    public function testOnlyAdminsCanChangeTheCameraAndInvalidInputIsRejected(): void
    {
        $method = new \ReflectionMethod(ThumbnailCameraController::class, 'update');
        $this->assertSame([], $method->getAttributes(NoAdminRequired::class));
        $this->assertSame([], $method->getAttributes(NoCSRFRequired::class));
        $config = $this->createMock(IAppConfig::class);
        $config->expects($this->never())->method('setValueArray');
        $controller = new ThumbnailCameraController('threedviewer', $this->createMock(IRequest::class), new ThumbnailCamera($config));
        $this->assertSame(400, $controller->update('../other', 'perspective')->getStatus());
        $this->assertSame(400, $controller->update('top', ['orthographic'])->getStatus());
        $this->assertSame(400, $controller->update('top', 'orthographic', 'false')->getStatus());
    }
}
