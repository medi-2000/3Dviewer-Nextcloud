/**
 * SPDX-FileCopyrightText: 2026 Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Refresh old MIME fallback URLs for AI8/EPS without touching stored previews.
 * Limit simultaneous requests so the single isolated renderer is not flooded.
 */
const ROW = '[data-cy-files-list-row-fileid][data-cy-files-list-row-name]'
const VERSION = '3'
const LIMIT = 4
const active = new Set()

function previewUrl(row, img) {
	try {
		const url = new URL(img.getAttribute('src'), window.location.href)
		if (url.origin !== window.location.origin || !url.pathname.endsWith('/core/preview')) return null
		if (url.searchParams.get('fileId') !== row.getAttribute('data-cy-files-list-row-fileid')) return null
		if (url.searchParams.get('tdv-ai8') === VERSION) return null
		url.searchParams.set('tdv-ai8', VERSION)
		return url
	} catch {
		return null
	}
}

function start() {
	if (!/\/apps\/files(?:\/|$)/.test(window.location.pathname)) return
	let pending = false
	const schedule = () => {
		if (pending) return
		pending = true
		requestAnimationFrame(() => {
			pending = false
			refresh()
		})
	}

	function request(img, url) {
		active.add(img)
		let retried = false
		let timer
		const finish = () => {
			clearTimeout(timer)
			img.removeEventListener('load', onLoad)
			img.removeEventListener('error', onLoad)
			active.delete(img)
			schedule()
		}
		const onLoad = () => {
			// A virtual row can be recycled while the request is in flight.
			if (img.src !== url.href) {
				finish()
				return
			}
			if (img.naturalWidth <= 24 && !retried) {
				retried = true
				url.searchParams.set('tdv-ai8-retry', String(Date.now()))
				img.src = url.href
				return
			}
			finish()
		}
		img.addEventListener('load', onLoad)
		img.addEventListener('error', onLoad)
		timer = setTimeout(finish, 55000)
		img.loading = 'eager'
		img.src = url.href
	}

	function refresh() {
		if (active.size >= LIMIT) return
		const candidates = []
		for (const row of document.querySelectorAll(ROW)) {
			if (!/\.(ai8?|eps)$/i.test(row.getAttribute('data-cy-files-list-row-name') || '')) continue
			const rect = row.getBoundingClientRect()
			// Render visible and near-viewport rows first; scroll triggers more.
			if (rect.bottom < -window.innerHeight || rect.top > 2 * window.innerHeight) continue
			for (const img of row.querySelectorAll('.files-list__row-icon img[src]')) {
				if (active.has(img)) continue
				const url = previewUrl(row, img)
				if (url) candidates.push({ img, url, distance: Math.abs(rect.top) })
			}
		}
		candidates.sort((a, b) => a.distance - b.distance)
		for (const { img, url } of candidates) {
			if (active.size >= LIMIT) break
			request(img, url)
		}
	}

	const observer = new MutationObserver(schedule)
	observer.observe(document.body, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['src', 'data-cy-files-list-row-fileid', 'data-cy-files-list-row-name'],
	})
	window.addEventListener('scroll', schedule, { capture: true, passive: true })
	window.addEventListener('resize', schedule)
	schedule()
}

if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', start, { once: true })
} else {
	start()
}
