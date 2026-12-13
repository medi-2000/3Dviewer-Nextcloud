/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
// eslint-disable-next-line n/no-extraneous-import -- Nextcloud's shared translation library
import { translate as t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import { fetchStatus, uploadThumbnail } from './thumbnailApi.js'
import { loadModelForBackground } from './backgroundLoad.js'
import { renderInWorker } from './workerRenderer.js'
import { swapRowIcon } from './filesPage.js'
import { generateMissing } from './manualQueue.js'
import './manualPanel.css'

const PANEL_ID = 'threedviewer-manual-thumbnails'

// Files may still be showing a fallback icon from before the thumbnail was
// uploaded. Only revalidate visible, stale previews. Never rewrite a good PNG.
async function restore(id, status, signal) {
	const icon = document.querySelector('[data-cy-files-list-row-fileid="' + Number(id) + '"] .files-list__row-icon')
	const revision = status.camera?.revision
	const current = icon?.querySelector('img.files-list__row-icon-preview')
	if (!icon || icon.querySelector('img.threedviewer-thumbnail')
		|| (current?.naturalWidth > 16 && revision && new URL(current.src).searchParams.get('tdv') === revision)) {
		return
	}
	const url = new URL(generateUrl('/core/preview'), location.origin)
	url.search = new URLSearchParams({ fileId: id, x: 512, y: 512, a: 1, v: status.etag, tdv: revision || '' })
	const res = await fetch(url, { signal, cache: 'reload', credentials: 'same-origin' })
	if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) {
		throw new Error('Preview unavailable')
	}
	swapRowIcon(document, id, await res.blob())
}

function append(parent, tag, text = '') {
	const el = document.createElement(tag)
	el.textContent = text
	parent.appendChild(el)
	return el
}

export async function generateSelected(files) {
	const previous = document.getElementById(PANEL_ID)
	if (previous?.getAttribute('aria-busy') === 'true') {
		previous.focus()
		return
	}
	previous?.remove()
	const controller = new AbortController()
	const panel = append(document.body, 'section')
	panel.id = PANEL_ID
	panel.tabIndex = -1
	panel.setAttribute('aria-busy', 'true')
	const title = append(panel, 'strong', t('threedviewer', '3D thumbnails'))
	title.id = PANEL_ID + '-title'
	panel.setAttribute('aria-labelledby', title.id)
	const caption = append(panel, 'div', t('threedviewer', 'Checking the selected files…'))
	caption.setAttribute('role', 'status')
	const progress = append(panel, 'progress')
	progress.setAttribute('aria-labelledby', title.id)
	progress.max = new Set(files.map(item => item.id)).size
	progress.value = 0
	const summary = append(panel, 'div')
	const issues = append(panel, 'ul')
	const button = append(panel, 'button', t('threedviewer', 'Stop'))
	button.type = 'button'
	button.onclick = () => {
		controller.abort()
		button.disabled = true
	}
	const reasons = {
		large: t('threedviewer', 'The model and its companion files exceed 384 MB.'),
		complex: t('threedviewer', 'Open this model in 3D Viewer to generate its thumbnail.'),
		companion: t('threedviewer', 'A required companion file is missing.'),
		stale: t('threedviewer', 'The file or camera changed. Select the file again.'),
		denied: t('threedviewer', 'The file is unavailable or read-only.'),
		timeout: t('threedviewer', 'Rendering took longer than 3 minutes.'),
		browser: t('threedviewer', 'The browser could not render this model.'),
		failed: t('threedviewer', 'Could not create or load the thumbnail.'),
	}
	let created = 0
	let ready = 0
	const report = (file, outcome) => {
		if (outcome === 'running') {
			caption.textContent = (progress.value + 1) + ' / ' + progress.max + ' · ' + file.name
			return
		}
		if (outcome === 'created') {
			created++
		} else if (outcome === 'ready') {
			ready++
		} else {
			append(issues, 'li', file.name + ' — ' + reasons[outcome])
		}
		progress.value++
		summary.textContent = t('threedviewer', 'Created {created} · Already available {ready} · Failed {failed}', {
			created, ready, failed: issues.childElementCount,
		})
	}
	try {
		await generateMissing(files, {
			status: fetchStatus, load: loadModelForBackground, render: renderInWorker,
			upload: uploadThumbnail, restore,
			display: (id, blob) => swapRowIcon(document, id, blob),
		}, controller.signal, report)
		caption.textContent = controller.signal.aborted
			? t('threedviewer', 'Stopped')
			: issues.childElementCount ? t('threedviewer', 'Some thumbnails need attention') : t('threedviewer', 'Thumbnails ready')
	} catch {
		caption.textContent = reasons.failed
	} finally {
		panel.removeAttribute('aria-busy')
		button.disabled = false
		button.textContent = t('threedviewer', 'Close')
		button.onclick = () => panel.remove()
		document.dispatchEvent(new Event('threedviewer:manual-finished'))
	}
}
