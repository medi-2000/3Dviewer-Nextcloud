/* global expect, jest, test */
import { generateMissing, MANUAL_BYTES } from '../../../src/thumbnails/manualQueue.js'

const file = (id) => ({ id, name: 'model-' + id + '.stl' })
const camera = { revision: '0123456789abcdef', view: 'top', projection: 'orthographic' }
const record = (id, fields = {}) => [id, { name: file(id).name, dir: '/models', size: 80000000, canEdit: true, etag: 'etag', camera, ...fields }]
function mockApi(...entries) {
	return {
		status: jest.fn(async () => new Map(entries)),
		load: jest.fn(async () => ({ mainFile: { arrayBuffer: async () => new ArrayBuffer(16) } })),
		render: jest.fn(async () => 'png'),
		upload: jest.fn(async () => 'stored'),
		restore: jest.fn(),
		display: jest.fn(),
	}
}

test('loads only requested missing versions, once each, including a large model', async () => {
	const api = mockApi(record(1), record(2, { hasThumbnail: true }), record(3, { canEdit: false }), record(4))
	const report = jest.fn()
	await generateMissing([file(1), file(1), file(2), file(3)], api, new AbortController().signal, report)
	expect(api.status).toHaveBeenCalledWith([1, 2, 3])
	expect(api.load).toHaveBeenCalledTimes(1)
	expect(api.load).toHaveBeenCalledWith(1, file(1).name, 'stl', '/models', expect.objectContaining({ budgetBytes: MANUAL_BYTES }))
	expect(api.render).toHaveBeenCalledWith(expect.objectContaining({ manual: true, profile: camera }), expect.objectContaining({ timeoutMs: 180000 }))
	expect(api.upload).toHaveBeenCalledWith(1, 'etag', 'png', camera.revision)
	expect(api.display).toHaveBeenCalledWith(1, 'png')
	expect(api.restore).toHaveBeenCalledTimes(1)
	expect(report).toHaveBeenCalledWith(file(3), 'denied')
})

test('reports per-file limits, incomplete sets, concurrent edits and races independently', async () => {
	const api = mockApi(record(1, { size: MANUAL_BYTES + 1 }), record(2), record(3), record(4), record(5), record(6))
	api.load.mockResolvedValueOnce({ missingFiles: ['missing.mtl'] })
	api.render.mockRejectedValueOnce(new Error('broken'))
	api.upload.mockResolvedValueOnce('stale').mockResolvedValueOnce('exists')
	const outcomes = []
	await generateMissing([1, 2, 3, 4, 5, 6].map(file), api, new AbortController().signal, (_, result) => {
		if (result !== 'running') {
			outcomes.push(result)
		}
	})
	expect(outcomes).toEqual(['large', 'companion', 'failed', 'stale', 'ready', 'created'])
	expect(api.display).toHaveBeenCalledTimes(1)
	expect(api.restore).toHaveBeenCalledTimes(1)
})

test('stop aborts the current job before upload and leaves the remaining files untouched', async () => {
	const api = mockApi(record(1), record(2))
	const controller = new AbortController()
	api.render.mockImplementation(async () => { controller.abort() })
	await generateMissing([file(1), file(2)], api, controller.signal, jest.fn())
	expect(api.load).toHaveBeenCalledTimes(1)
	expect(api.upload).not.toHaveBeenCalled()
})

test('stale names and unsupported server responses do not trigger downloads', async () => {
	const api = mockApi(record(1, { name: 'changed.stl' }), record(2, { name: 'notes.txt' }))
	await generateMissing([file(1), { id: 2, name: 'notes.txt' }], api, new AbortController().signal, jest.fn())
	expect(api.load).not.toHaveBeenCalled()
})
