import { Box3, Vector3 } from 'three'
import { thumbnailCamera } from '../../../src/thumbnails/thumbnailCamera.js'

const top = { view: 'top', projection: 'orthographic' }
const views = ['top', 'bottom', 'front', 'back', 'left', 'right', 'angled']
const bounds = new Box3(new Vector3(12, -9, -42), new Vector3(90, 12, 6))

test('a top print reads left to right with the original Y direction pointing up', () => {
	const camera = thumbnailCamera(bounds, 75, top)
	expect(camera.isOrthographicCamera).toBe(true)
	expect(camera.getWorldDirection(new Vector3()).y).toBeCloseTo(-1)
	const center = bounds.getCenter(new Vector3())
	const origin = center.clone().project(camera)
	expect(origin.x).toBeCloseTo(0)
	expect(origin.y).toBeCloseTo(0)
	expect(center.clone().add(new Vector3(1, 0, 0)).project(camera).x).toBeGreaterThan(0)
	expect(center.clone().add(new Vector3(0, 0, -1)).project(camera).y).toBeGreaterThan(0)
	expect(center.clone().add(new Vector3(1, 10, 0)).project(camera).x)
		.toBeCloseTo(center.clone().add(new Vector3(1, -10, 0)).project(camera).x)
})

test.each(views)('the %s view fits every corner, even for flat and deep models', (view) => {
	for (const box of [bounds, new Box3(new Vector3(), new Vector3(0.1, 2000, 0.1)), new Box3(new Vector3(), new Vector3(200, 0, 12))]) {
		for (const projection of ['orthographic', 'perspective']) {
			const camera = thumbnailCamera(box, 75, { view, projection })
			expect(Boolean(camera.isOrthographicCamera)).toBe(projection === 'orthographic')
			for (const x of [box.min.x, box.max.x]) {
				for (const y of [box.min.y, box.max.y]) {
					for (const z of [box.min.z, box.max.z]) {
						const point = new Vector3(x, y, z).project(camera)
						expect(Math.max(...point.toArray().map(Math.abs))).toBeLessThan(1)
					}
				}
			}
		}
	}
})

test('top view fits the footprint, independently of the height', () => {
	const box = new Box3(new Vector3(), new Vector3(5, 800, 4))
	const camera = thumbnailCamera(box, 75, top)
	expect(camera.right - camera.left).toBeCloseTo(5.5)
})

test('unusable bounds are rejected, and an unknown view falls back to the original camera', () => {
	expect(thumbnailCamera(new Box3(), 75, top)).toBeNull()
	expect(thumbnailCamera(new Box3(new Vector3(), new Vector3()), 75, top)).toBeNull()
	expect(thumbnailCamera(bounds, 0, top)).toBeNull()
	expect(thumbnailCamera(bounds, 75, { view: 'constructor' }).position).toEqual(thumbnailCamera(bounds, 75).position)
})
