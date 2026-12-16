import { isPrintPreview, printCameraFit, printPreviewProfile } from '../../../src/thumbnails/printPreview.js'

describe('print preview profile and camera', () => {
	it('is restricted to STL and 3MF', () => {
		expect(isPrintPreview('STL')).toBe(true)
		expect(isPrintPreview('3mf')).toBe(true)
		expect(isPrintPreview('obj')).toBe(false)
	})
	it('centers a translated model from above without letting height shrink the silhouette', () => {
		const fit = printCameraFit([100, 8, 200], [180, 90, 240])
		expect(fit.center).toEqual([140, 49, 220])
		expect(fit.direction).toEqual([0, 1, 0])
		expect(fit.up).toEqual([0, 0, -1])
		expect(fit.radius).toBeCloseTo(40 / 0.9)
		expect(fit.position[1] - 90).toBeGreaterThan(fit.near)
		expect(fit.position[1] - 8).toBeLessThan(fit.far)
	})
	it.each(['top', 'isometric', 'front', 'right'])('fits all corners in %s view', view => {
		const fit = printCameraFit([-2, -3, -4], [2, 3, 4], { view })
		for (const x of [-2, 2]) for (const y of [-3, 3]) for (const z of [-4, 4]) {
			for (const axis of [fit.right, fit.up]) {
				expect(Math.abs(x * axis[0] + y * axis[1] + z * axis[2])).toBeLessThanOrEqual(fit.radius * 0.9 + 1e-10)
			}
		}
	})
	it.each([0.1, 1, 100])('normalizes the occupied depth for height %s', height => {
		const fit = printCameraFit([-50, 0, -40], [50, height, 40])
		const top = (fit.position[1] - height - fit.near) / (fit.far - fit.near)
		const bottom = (fit.position[1] - fit.near) / (fit.far - fit.near)
		expect(fit.depthMin).toBeCloseTo(top)
		expect(fit.depthSpan).toBeCloseTo(bottom - top)
		expect(fit.depthMin + fit.depthSpan).toBeLessThanOrEqual(1)
	})
	it('rejects invalid bounds and sanitizes invalid settings', () => {
		expect(printCameraFit([0, 0, 0], [0, 0, 0])).toBeNull()
		expect(printCameraFit([0, 0, 0], [Infinity, 1, 1])).toBeNull()
		expect(printPreviewProfile({ light: 1000, view: 'bad', color: 'bad' })).toEqual(printPreviewProfile())
	})
})
