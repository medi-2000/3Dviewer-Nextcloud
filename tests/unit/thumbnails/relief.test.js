/* global describe, expect, it, jest */

import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Points, Scene } from 'three'
import { thumbnailCamera } from '../../../src/thumbnails/thumbnailCamera.js'
import { reliefRange, renderRelief } from '../../../src/thumbnails/relief.js'

function sample(view = 'top', projection = 'orthographic') {
	const root = new Group()
	const material = new MeshStandardMaterial({ color: 0x888888 })
	const model = new Mesh(new BoxGeometry(100, 15, 90), material)
	model.position.set(45, 37, -74)
	root.add(model)
	const bounds = new Box3().setFromObject(root)
	const camera = thumbnailCamera(bounds, 75, { view, projection })
	return { root, model, bounds, camera }
}

describe('Relief in thumbnail plan views', () => {
	it.each(['top', 'bottom'])('measures the visible heights from the %s', (view) => {
		const { root, bounds, camera } = sample(view)
		const { start, range } = reliefRange(root, bounds, camera, view)
		for (const thickness of [2, 6, 15]) {
			const point = root.children[0].position.clone()
			point.y = (view === 'top') ? bounds.min.y + thickness : bounds.max.y - thickness
			const z = (point.project(camera).z + 1) / 2
			expect(1 - (z - start) / range).toBeCloseTo(thickness / 15, 6)
		}
	})

	it('keeps the original render for other views, materials and non-solid geometry', () => {
		const { root, model, bounds, camera } = sample()
		const range = () => reliefRange(root, bounds, camera, 'top')
		expect(range()).not.toBeNull()
		expect(reliefRange(root, bounds, camera, 'front')).toBeNull()
		expect(reliefRange(root, bounds, sample('top', 'perspective').camera, 'top')).toBeNull()
		model.material.color.set(0xbb0033)
		expect(range()).toBeNull()
		model.material.color.set(0xffffff)
		model.material.vertexColors = true
		expect(range()).toBeNull()
		model.material.vertexColors = false
		model.material.transparent = true
		expect(range()).toBeNull()
		model.material.transparent = false
		root.add(new Points())
		expect(range()).toBeNull()
	})

	it('keeps tall models, zero-height geometry and textured faces unchanged', () => {
		const { root, bounds, camera, model } = sample()
		const tall = bounds.clone()
		tall.max.y = tall.min.y + 75
		const plane = bounds.clone()
		plane.max.y = plane.min.y
		expect(reliefRange(root, tall, camera, 'top')).toBeNull()
		expect(reliefRange(root, plane, camera, 'top')).toBeNull()
		model.material.map = {}
		expect(reliefRange(root, bounds, camera, 'top')).toBeNull()
	})

	it('renders the model into a depth target and the shaded image onto the canvas', () => {
		const { root, bounds, camera } = sample()
		const scene = new Scene()
		scene.add(root)
		const draws = []
		let target
		const renderer = {
			setRenderTarget(t) { target = t },
			getRenderTarget: () => target,
			render(object) { draws.push({ object, target }) },
		}
		renderRelief(renderer, scene, camera, 512, reliefRange(root, bounds, camera, 'top'))
		expect(draws).toHaveLength(2)
		expect(draws[0].object).toBe(scene)
		expect(draws[0].target.depthTexture.isDepthTexture).toBe(true)
		expect(draws[1].target).toBeNull()
		expect(draws[1].object.material.uniforms.distances.value).toBe(draws[0].target.depthTexture)
		expect(root.parent).toBe(scene)
	})

	it('returns to the canvas and releases the temporary target on failure', () => {
		const { root, bounds, camera } = sample()
		let target
		const dispose = jest.fn()
		const renderer = {
			setRenderTarget(t) {
				target = t
				t?.addEventListener('dispose', dispose)
			},
			getRenderTarget: () => target,
			render() { throw new Error('test failure') },
		}
		expect(() => renderRelief(renderer, new Scene(), camera, 512, reliefRange(root, bounds, camera, 'top'))).toThrow('test failure')
		expect(target).toBeNull()
		expect(dispose).toHaveBeenCalledTimes(1)
	})
})
