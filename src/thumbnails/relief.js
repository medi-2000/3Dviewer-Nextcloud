/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * A vertical wall is edge-on in a plan view. Two parallel faces on either
 * side of it receive identical lighting. Use the actual depth buffer to
 * distinguish the raised design from its backing without tilting the model.
 */

import { DepthTexture, Mesh, NearestFilter, PlaneGeometry, ShaderMaterial, WebGLRenderTarget } from 'three'

/**
 * Keep the original appearance of textured, coloured and transparent objects,
 * scans and tall models. All lengths are relative to the model's footprint.
 *
 * @param {THREE.Object3D} model - Model in its own display state
 * @param {THREE.Box3} box - World bounds
 * @param {THREE.Camera} camera - Thumbnail camera
 * @param {string} view - Selected direction
 * @return {?object} Normalised depth of the nearest face and depth range
 */
export function reliefRange(model, box, camera, view) {
	if (!camera.isOrthographicCamera || (view !== 'top' && view !== 'bottom')) {
		return null
	}
	const height = box.max.y - box.min.y
	const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z)
	if (!(height > width * 0.0001 && height <= width * 0.55)) {
		return null
	}

	let solid = false
	let unsupported = false
	model.traverseVisible((part) => {
		if (part.isPoints || part.isLine || part.isSprite || part.isInstancedMesh) {
			unsupported = true
		}
		if (!part.isMesh || unsupported) {
			return
		}
		solid = true
		const materials = Array.isArray(part.material) ? part.material : [part.material]
		unsupported = materials.some(m => !m?.color || m.map || m.vertexColors || m.transparent
			|| m.alphaMap || m.normalMap || m.bumpMap || m.wireframe || m.opacity < 1
			|| Math.max(m.color.r, m.color.g, m.color.b) - Math.min(m.color.r, m.color.g, m.color.b) > 0.015)
	})
	if (!solid || unsupported) {
		return null
	}

	// Orthographic depth is linear. Project distances along the chosen view
	// axis so offsets, file units and the camera's clip planes cancel out.
	const nearest = view === 'top' ? camera.position.y - box.max.y : box.min.y - camera.position.y
	const span = camera.far - camera.near
	return { start: (nearest - camera.near) / span, range: height / span }
}

const fragmentShader = `
	uniform sampler2D surface;
	uniform sampler2D distances;
	uniform float startDepth;
	uniform float depthRange;
	uniform float texel;
	varying vec2 vUv;

	// Only a nearer *surface* can cast a contact shadow. Ignore the clear
	// depth at the transparent background and in openings in the cutter.
	float occlusion(vec2 direction, float radius, float depth) {
		float z = texture2D(distances, vUv + direction * radius * texel).x;
		float delta = (depth - z) / depthRange;
		return smoothstep(0.012 * radius, 0.065 * radius, delta);
	}

	void main() {
		vec4 source = texture2D(surface, vUv);
		float depth = texture2D(distances, vUv).x;
		if (source.a == 0.0 || depth >= 1.0) {
			gl_FragColor = source;
			#include <colorspace_fragment>
			return;
		}
		float height = clamp(1.0 - (depth - startDepth) / depthRange, 0.0, 1.0);
		// Dark ink on a light backing stays legible at Files' small icon size.
		// Preserve lighting on bevels. A thin shadow at each step picks out
		// small differences in height, even if a high rim sets the overall range.
		float light = linearToOutputTexel(source).g;
		// The perimeter can be several times higher than the design.
		float tone = mix(0.91, 0.20, smoothstep(0.10, 0.46, height));
		tone += (light - 0.40) * 0.24;
		float edge = 0.0;
		for (int i = 0; i < 8; i++) {
			float angle = float(i) * 0.7853981634;
			vec2 dir = vec2(cos(angle), sin(angle));
			edge += occlusion(dir, 1.0, depth) + 0.6 * occlusion(dir, 2.5, depth);
		}
		vec2 key = vec2(-0.65, 0.76);
		float shade = 0.11 * occlusion(key, 3.0, depth) + 0.06 * occlusion(key, 5.0, depth);
		tone = clamp(tone - edge * 0.045 - shade, 0.09, 0.96);
		gl_FragColor = vec4(vec3(tone), source.a);
	}
`

/**
 * Use one depth-tested draw and a full-screen pass. Both work in a worker.
 *
 * @param {THREE.WebGLRenderer} renderer - Dedicated thumbnail renderer
 * @param {THREE.Scene} scene - Model and standard lighting
 * @param {THREE.Camera} camera - Orthographic plan view
 * @param {number} size - Render width and height in pixels
 * @param {object} depth - Depth interval from reliefRange
 */
export function renderRelief(renderer, scene, camera, size, depth) {
	const target = new WebGLRenderTarget(size, size, {
		depthTexture: new DepthTexture(size, size),
		minFilter: NearestFilter,
		magFilter: NearestFilter,
	})
	const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
		uniforms: {
			surface: { value: target.texture },
			distances: { value: target.depthTexture },
			startDepth: { value: depth.start },
			depthRange: { value: depth.range },
			texel: { value: 1 / size },
		},
		vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
		fragmentShader,
		depthTest: false,
		depthWrite: false,
	}))
	quad.frustumCulled = false
	try {
		renderer.setRenderTarget(target)
		renderer.render(scene, camera)
		renderer.setRenderTarget(null)
		renderer.render(quad, camera)
	} finally {
		if (renderer.getRenderTarget() === target) {
			renderer.setRenderTarget(null)
		}
		quad.geometry.dispose()
		quad.material.dispose()
		target.dispose()
	}
}
