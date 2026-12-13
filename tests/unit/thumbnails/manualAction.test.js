/* global expect, jest, test */
import { getFileActions, registerFileAction } from '@nextcloud/files'
import { getLanguage, register } from '@nextcloud/l10n'
import { registerThumbnailAction } from '../../../src/thumbnails/manualAction.js'
import { generateSelected } from '../../../src/thumbnails/manualPanel.js'

jest.mock('@nextcloud/files', () => ({
	FileType: { File: 'file' },
	Permission: { UPDATE: 2 },
	getFileActions: jest.fn(() => []),
	registerFileAction: jest.fn(),
}), { virtual: true })
jest.mock('@nextcloud/l10n', () => ({ getLanguage: jest.fn(), register: jest.fn(), translate: (_, value) => value }), { virtual: true })
jest.mock('../../../src/thumbnails/manualPanel.js', () => ({ generateSelected: jest.fn() }))

test('one Files command handles a file or the editable models in a mixed selection', async () => {
	registerThumbnailAction()
	expect(register).not.toHaveBeenCalled()
	const action = registerFileAction.mock.calls[0][0]
	getFileActions.mockReturnValue([action])
	registerThumbnailAction()
	expect(registerFileAction).toHaveBeenCalledTimes(1)
	const item = { type: 'file', fileid: 44, basename: 'Stamp.3MF', permissions: 3 }
	const other = { ...item, fileid: 61, basename: 'shape.STL' }
	const skipped = [{ ...item, type: 'folder' }, { ...item, permissions: 1 }, { ...item, basename: 'note.txt' }]
	expect(action.enabled({ nodes: skipped })).toBe(false)
	expect(action.enabled({ nodes: [item], view: { id: 'trashbin' } })).toBe(false)
	expect(action.enabled({ nodes: [item] })).toBe(true)
	expect(action.displayName({ nodes: [item] })).toBe('Generate thumbnail')
	expect(await action.exec({ nodes: [item] })).toBeNull()
	expect(generateSelected).toHaveBeenCalledWith([{ id: 44, name: item.basename }])
	const nodes = [item, ...skipped, other]
	expect(await action.execBatch({ nodes })).toEqual(nodes.map(() => null))
	expect(generateSelected).toHaveBeenLastCalledWith([{ id: 44, name: item.basename }, { id: 61, name: other.basename }])
})

test('Files with an older Bulgarian catalogue receives the commands on first use', () => {
	getFileActions.mockReturnValue([])
	getLanguage.mockReturnValue('bg')
	registerThumbnailAction()
	expect(register).toHaveBeenCalledWith('threedviewer', expect.objectContaining({
		'Generate thumbnail': 'Генерирай миниатюра',
		'Generate thumbnails for 3D files': 'Генерирай миниатюри за 3D файловете',
	}))
})
