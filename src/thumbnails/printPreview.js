/**
 * SPDX-FileCopyrightText: 2026 Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Print-model thumbnail profile, independent of the interactive viewer.
 * STL and 3MF loaders already convert Z-up to Y-up.
 */
export const PRINT_PREVIEW_DEFAULTS = Object.freeze({
	view: 'top',
	color: '#69b5dc',
	background: 'transparent',
	light: 100,
	relief: 100,
	padding: 5,
})

export function printPreviewProfile(raw = {}) {
	const defaults = PRINT_PREVIEW_DEFAULTS
	const color = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
	const number = (key, min, max) => Number.isFinite(raw?.[key]) && raw[key] >= min && raw[key] <= max ? raw[key] : defaults[key]
	return {
		view: ['top', 'isometric', 'front', 'right'].includes(raw?.view) ? raw.view : defaults.view,
		color: color(raw?.color) ? raw.color : defaults.color,
		background: raw?.background === 'transparent' || color(raw?.background) ? raw.background : defaults.background,
		light: number('light', 50, 200),
		relief: number('relief', 0, 200),
		padding: number('padding', 2, 20),
	}
}

export function isPrintPreview(extension) {
	return ['stl', '3mf'].includes(String(extension).toLowerCase())
}

// Project the eight bounding-box corners into the orthographic camera basis.
// In the top view the original model's +Y points up the image (-Z after loading).
export function printCameraFit(min, max, raw) {
	const profile = printPreviewProfile(raw)
	if (![...min, ...max].every(Number.isFinite) || min.some((v, i) => v > max[i])) return null
	const center = min.map((v, i) => v / 2 + max[i] / 2)
	const half = max.map((v, i) => (v - min[i]) / 2)
	const unit = (v) => {
		const length = Math.hypot(...v)
		return v.map(n => n / length)
	}
	const direction = {
		top: [0, 1, 0],
		isometric: unit([1, 1, 1]),
		front: [0, 0, 1],
		right: [1, 0, 0],
	}[profile.view]
	const right = profile.view === 'top' || profile.view === 'front'
		? [1, 0, 0]
		: profile.view === 'right' ? [0, 0, -1] : unit([1, 0, -1])
	const [a, b, c] = direction
	const [d, e, f] = right
	const up = [b * f - c * e, c * d - a * f, a * e - b * d]
	const extent = (axis) => axis.reduce((sum, n, i) => sum + Math.abs(n) * half[i], 0)
	const radius = Math.max(extent(right), extent(up)) / (1 - 2 * profile.padding / 100)
	const depth = extent(direction)
	if (!(radius > 0) || !Number.isFinite(radius + depth)) return null
	const gap = Math.max(radius * 0.02, depth * 0.02)
	const distance = depth + radius + gap
	return {
		center, up, right, direction, radius,
		position: center.map((v, i) => v + direction[i] * distance),
		near: radius,
		far: distance + depth + gap,
		// Actual model depth in normalized device coordinates, not the whole padded frustum.
		depthMin: gap / (distance + depth + gap - radius),
		depthSpan: 2 * depth / (distance + depth + gap - radius),
	}
}
