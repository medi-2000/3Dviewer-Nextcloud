/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
// eslint-disable-next-line n/no-extraneous-import -- Same Files API as the 3D sidebar
import { FileType, Permission, getFileActions, registerFileAction } from '@nextcloud/files'
// eslint-disable-next-line n/no-extraneous-import -- Nextcloud's shared translation library
import { getLanguage, register, translate as t } from '@nextcloud/l10n'
import { translations as bg } from '../../l10n/bg.json'
import { isThumbnailFormat } from './formats.js'

const ID = 'threedviewer-generate-thumbnail'
const icon = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 17l5-5 4 4 2-2 6 6M16 3v5m-2.5-2.5h5"/><circle cx="8" cy="9" r="1"/></svg>'

export function canGenerate(node) {
	const name = node?.basename || ''
	const dot = name.lastIndexOf('.')
	return node?.type === FileType.File && Number.isSafeInteger(node.fileid) && node.fileid > 0
		&& (node.permissions & Permission.UPDATE) !== 0
		&& dot > 0 && isThumbnailFormat(name.slice(dot + 1))
}

export function registerThumbnailAction() {
	if (getFileActions().some(action => action.id === ID)) {
		return
	}
	// An in-place app update can leave Files with the previous bg.js for the
	// same Nextcloud version. Merge the bundled copy only for a stale catalogue.
	if (getLanguage() === 'bg' && t('threedviewer', 'Generate thumbnail') === 'Generate thumbnail') {
		register('threedviewer', bg)
	}
	const run = async (nodes) => {
		const files = nodes.filter(canGenerate).map(node => ({ id: node.fileid, name: node.basename }))
		if (files.length) {
			const { generateSelected } = await import('./manualPanel.js')
			await generateSelected(files)
		}
	}
	registerFileAction({
		id: ID,
		order: 28,
		displayName: ({ nodes }) => nodes.length === 1
			? t('threedviewer', 'Generate thumbnail')
			: t('threedviewer', 'Generate thumbnails for 3D files'),
		iconSvgInline: () => icon,
		enabled: ({ nodes, view }) => view?.id !== 'trashbin' && nodes.some(canGenerate),
		async exec({ nodes }) {
			await run(nodes)
			return null
		},
		async execBatch({ nodes }) {
			await run(nodes)
			return nodes.map(() => null)
		},
	})
}
