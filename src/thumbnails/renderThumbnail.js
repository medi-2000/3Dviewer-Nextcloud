/**
 * SPDX-FileCopyrightText: 2025 Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Fixed-look thumbnail renderer. Every thumbnail, whether made in the viewer or in a
 * background worker, goes through here so they all look the same: transparent
 * background, the default lighting preset and the viewer's default camera framing.
 *
 * Runs in a Web Worker as well as on the main thread, so it must not touch `document`
 * or `window`, and imports only plain-data config modules (not viewer-config.js) and
 * the plain registries of what viewer tools changed (ownDisplayState and its parts).
 */

import {
	AmbientLight,
	Box3,
	DirectionalLight,
	PerspectiveCamera,
	OrthographicCamera,
	MeshLambertMaterial,
	PCFShadowMap,
	DoubleSide,
	PointLight,
	Scene,
	WebGLRenderer,
} from 'three'
import { DEFAULT_CAMERA_FOV } from '../config/cameraDefaults.js'
import { LIGHT_LAYOUT, LIGHTING_PRESETS } from '../config/lightingPresets.js'
import { withOwnDisplayState } from '../utils/ownDisplayState.js'
import { computeCameraFit } from './cameraFit.js'
import { isPrintPreview, printCameraFit, printPreviewProfile } from './printPreview.js'
import { EmptyModelError } from './errors.js'

// Defined beside the worker's own errors; re-exported so callers keep one import site
export { EmptyModelError }

const DEFAULT_SIZE = 512
const PNG = 'image/png'

/**
 * Add the default lighting preset to a scene.
 *
 * @param {THREE.Scene} scene - Scene to light
 */
function addDefaultLights(scene) {
	const preset = LIGHTING_PRESETS.default

	scene.add(new AmbientLight(LIGHT_LAYOUT.ambientColor, preset.ambient.intensity))

	const directional = new DirectionalLight(LIGHT_LAYOUT.directionalColor, preset.directional.intensity)
	directional.position.set(preset.directional.x, preset.directional.y, preset.directional.z)
	scene.add(directional)

	const point = new PointLight(LIGHT_LAYOUT.pointColor, preset.point.intensity, LIGHT_LAYOUT.pointDistance)
	point.position.set(LIGHT_LAYOUT.pointPosition.x, LIGHT_LAYOUT.pointPosition.y, LIGHT_LAYOUT.pointPosition.z)
	scene.add(point)
}

/**
 * Encode the canvas as a PNG blob.
 *
 * @param {HTMLCanvasElement|OffscreenCanvas} canvas - Canvas holding the rendered frame
 * @return {Promise<Blob>} The PNG
 */
function encodePng(canvas) {
	if (typeof canvas.convertToBlob === 'function') {
		return canvas.convertToBlob({ type: PNG })
	}
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) {
				resolve(blob)
			} else {
				reject(new Error('Could not encode the thumbnail as PNG'))
			}
		}, PNG)
	})
}

/**
 * Render a model to a transparent PNG.
 *
 * The model is placed in a temporary scene for the render and put back under its
 * original parent afterwards; its materials and transforms are not modified. It is
 * framed and drawn as it is, whatever a viewer tool is showing of it (see
 * ownDisplayState.js): a render mode's stand-ins (Clay, Normals, X-ray) come off and a
 * G-code layer the layer slider hid is drawn. The viewer's state is back before the
 * image is encoded.
 *
 * @param {THREE.Object3D} object3D - Model to render
 * @param {object} options - Render options
 * @param {HTMLCanvasElement|OffscreenCanvas} options.canvas - Canvas to render on
 * @param {number} [options.size] - Width and height in pixels
 * @param {number} [options.fovDegrees] - Camera field of view, the viewer default when omitted
 * @return {Promise<Blob>} The PNG
 * @throws {EmptyModelError} When the model has no geometry to frame
 */
export async function renderThumbnail(object3D, { canvas, size = DEFAULT_SIZE, fovDegrees, extension, appearance } = {}) {
	const renderer = new WebGLRenderer({
		canvas,
		alpha: true,
		preserveDrawingBuffer: true,
		antialias: true,
	})

	const originalParent = object3D.parent
	const originalIndex = originalParent ? originalParent.children.indexOf(object3D) : -1
	const scene = new Scene()
	let moved = false
	// A splat is drawn by Spark, after its sort for the camera (splats/sparkHost.js)
	const splat = Boolean(object3D.userData?.tdvSplat)
	let spark = null
	let printMaterial = null
	let printKey = null
	const shadowState = []
	const print = isPrintPreview(extension) && !splat
	const profile = printPreviewProfile(appearance)

	/**
	 * Take the model out of the temporary scene and back under its original parent.
	 * Safe to call more than once, and a no-op if the model never left its parent.
	 */
	const restoreModel = () => {
		if (!moved) {
			return
		}
		moved = false
		scene.remove(object3D)
		if (originalParent) {
			// Back at its old index, so sibling order is unchanged
			originalParent.children.splice(originalIndex, 0, object3D)
			object3D.parent = originalParent
		}
		object3D.updateWorldMatrix(true, true)
	}

	try {
		renderer.setClearColor(print && profile.background !== 'transparent' ? profile.background : 0x000000, print && profile.background !== 'transparent' ? 1 : 0)
		renderer.setPixelRatio(1)
		renderer.setSize(size, size, false)

		let camera = null
		// Scene.add detaches the model from its parent, so its world matrix is now
		// relative to the scene, which is what both the fit and the render use.
		scene.add(object3D)
		moved = true
		if (!print) {
			addDefaultLights(scene)
		}

		// The model as it is, whatever a viewer tool is showing of it, for the fit as well
		// as the render: a part a tool moved is framed where the model puts it
		withOwnDisplayState(object3D, () => {
			object3D.updateWorldMatrix(true, true)

			if (print) {
				const box = new Box3().setFromObject(object3D)
				const fit = printCameraFit(box.min.toArray(), box.max.toArray(), profile)
				if (!fit) {
					throw new EmptyModelError()
				}
				const { radius, near, far, position, center, up, right, direction, depthMin, depthSpan } = fit
				camera = new OrthographicCamera(-radius, radius, radius, -radius, near, far)
				camera.position.set(...position)
				camera.up.set(...up)
				camera.lookAt(...center)
				camera.updateMatrixWorld()
				const level = profile.light / 100
				scene.add(new AmbientLight(0xffffff, 0.42 * level))
				const key = new DirectionalLight(0xffffff, 1.65 * level)
				printKey = key
				const extent = Math.max(radius, ...box.getSize(box.min.clone()).toArray())
				// Raking light makes vertical edges and recessed details legible.
				key.position.set(...center.map((v, i) => v + extent * (0.85 * direction[i] - 1.4 * right[i] + 1.2 * up[i])))
				key.target.position.set(...center)
				scene.add(key, key.target)
				if (profile.relief > 0 && renderer.shadowMap) {
					renderer.shadowMap.enabled = true
					renderer.shadowMap.type = PCFShadowMap
					key.castShadow = true
					key.shadow.mapSize.set(1024, 1024)
					const shadowCamera = key.shadow.camera
					shadowCamera.left = shadowCamera.bottom = -extent
					shadowCamera.right = shadowCamera.top = extent
					shadowCamera.near = radius * 0.001
					shadowCamera.far = extent * 5
					shadowCamera.updateProjectionMatrix()
					key.shadow.bias = -0.00015
					key.shadow.normalBias = radius * 0.0005
					object3D.traverse(child => {
						if (!child.isMesh) {
							return
						}
						shadowState.push([child, child.castShadow, child.receiveShadow])
						child.castShadow = child.receiveShadow = true
					})
				}
				// A temporary override avoids changing the user's materials or geometry.
				// Depth shading differentiates recessed surfaces even in a true top view.
				let textured = false
				object3D.traverse((part) => {
					const materials = Array.isArray(part.material) ? part.material : [part.material]
					if (materials.some(material => material?.map || material?.vertexColors)) {
						textured = true
					}
				})
				if (!textured) {
					printMaterial = new MeshLambertMaterial({ color: profile.color, side: DoubleSide })
					printMaterial.onBeforeCompile = (shader) => {
						shader.uniforms.printRelief = { value: Math.min(0.8, 0.55 * profile.relief / 100) }
						shader.uniforms.printDepthMin = { value: depthMin }
						shader.uniforms.printDepthSpan = { value: Math.max(depthSpan, 0.0001) }
						shader.fragmentShader = 'uniform float printRelief;\nuniform float printDepthMin;\nuniform float printDepthSpan;\n' + shader.fragmentShader.replace(
							'#include <color_fragment>',
							'#include <color_fragment>\n diffuseColor.rgb *= 1.0 - printRelief * clamp((gl_FragCoord.z - printDepthMin) / printDepthSpan, 0.0, 1.0);',
						)
					}
					scene.overrideMaterial = printMaterial
				}
				renderer.render(scene, camera)
				return
			}

			const fov = fovDegrees ?? DEFAULT_CAMERA_FOV
			const fit = computeCameraFit(new Box3().setFromObject(object3D), fov)
			if (!fit) {
				throw new EmptyModelError()
			}

			// Same near/far scaling the viewer applies after fitting
			const distance = fit.position[2] - fit.target[2]
			camera = new PerspectiveCamera(fov, 1, distance / 100, distance * 100)
			camera.position.set(...fit.position)
			camera.lookAt(...fit.target)
			camera.updateMatrixWorld()

			if (!splat) {
				renderer.render(scene, camera)
			}
		})
		if (splat) {
			const { attachSpark } = await import('../splats/sparkHost.js')
			spark = await attachSpark(scene, renderer)
			await spark.prepare(camera)
			renderer.render(scene, camera)
		}

		// The render is synchronous and the encode snapshots the bitmap when it is
		// called, so give a live model back to its parent before awaiting the encode:
		// the viewer's frame loop must not draw without it in the meantime.
		const encoded = encodePng(canvas)
		for (const [mesh, cast, receive] of shadowState.splice(0)) {
			mesh.castShadow = cast
			mesh.receiveShadow = receive
		}
		restoreModel()

		// Encode before the context is lost, or the drawing buffer is gone
		return await encoded
	} finally {
		spark?.dispose()
		for (const [mesh, cast, receive] of shadowState) {
			mesh.castShadow = cast
			mesh.receiveShadow = receive
		}
		printKey?.shadow.dispose()
		restoreModel()
		printMaterial?.dispose()
		scene.clear()
		renderer.dispose()
		renderer.forceContextLoss()
	}
}
