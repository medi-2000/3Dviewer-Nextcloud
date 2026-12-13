/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * A separate camera for the square PNG. Never change the viewer camera or the model.
 */

import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { computeCameraFit } from './cameraFit.js'

// From the model towards the eye. STL and 3MF are rotated from Z-up to Y-up on
// import. Screen right and screen up in the top view are the file's +X and +Y.
const VIEWS = new Map([
	['angled', [0.5, 0.5, 1]],
	['top', [0, 1, 0]],
	['bottom', [0, -1, 0]],
	['front', [0, 0, 1]],
	['back', [0, 0, -1]],
	['left', [-1, 0, 0]],
	['right', [1, 0, 0]],
])

/**
 * Fit a bounding box in camera space, including the depth of tall, narrow prints.
 *
 * @param {import('three').Box3} box - Bounds after the loader's axis conversion
 * @param {number} fov - Vertical field of view in degrees
 * @param {object} [profile] - Shared thumbnail camera settings
 * @return {import('three').Camera|null} Ready to render, or null for unusable bounds
 */
export function thumbnailCamera(box, fov, profile) {
	const fit = computeCameraFit(box, fov)
	if (!fit || fov <= 0 || fov >= 180) {
		return null
	}

	const view = VIEWS.has(profile?.view) ? profile.view : 'angled'
	const ortho = profile?.projection === 'orthographic'
	const size = box.getSize(new Vector3())
	const span = Math.max(size.x, size.y, size.z)
	if (!(span > 0) || !Number.isFinite(span)) {
		return null
	}

	// Preserve the original framing for installations without a saved preference.
	if (view === 'angled' && !ortho) {
		const distance = fit.position[2] - fit.target[2]
		const camera = new PerspectiveCamera(fov, 1, distance / 100, distance * 100)
		camera.position.set(...fit.position)
		camera.lookAt(...fit.target)
		camera.updateMatrixWorld()
		return camera
	}

	const eye = new Vector3(...VIEWS.get(view)).normalize()
	const up = Math.abs(eye.y) === 1 ? new Vector3(0, 0, -eye.y) : new Vector3(0, 1, 0)
	const right = new Vector3().crossVectors(up, eye).normalize()
	up.crossVectors(eye, right)

	// The extent of the box along an axis is the sum of its projected edges.
	const extent = (axis) => Math.abs(axis.x) * size.x + Math.abs(axis.y) * size.y + Math.abs(axis.z) * size.z
	const half = (Math.max(extent(right), extent(up)) || span) * 0.55
	const depth = extent(eye) / 2
	const clearance = ortho ? span : half / Math.tan(fov * Math.PI / 360)
	const distance = depth + clearance
	const near = clearance / 2
	const far = distance + depth + clearance
	if (![half, distance, near, far].every(Number.isFinite) || near <= 0 || half <= 0) {
		return null
	}
	const camera = ortho
		? new OrthographicCamera(-half, half, half, -half, near, far)
		: new PerspectiveCamera(fov, 1, near, far)
	camera.up.copy(up)
	camera.position.set(...fit.target).addScaledVector(eye, distance)
	camera.lookAt(...fit.target)
	camera.updateMatrixWorld()
	return camera
}
