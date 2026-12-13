/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Explicit requests have a separate, per-model budget. Run one disposable
 * worker at a time, independent of automatic capture and its skip list.
 */
import { isThumbnailFormat } from './formats.js'

export const MANUAL_BYTES = 384 * 1024 * 1024
const MANUAL_MS = 180000

async function one(file, status, api, signal) {
	if (!status?.canEdit) {
		return 'denied'
	}
	const extension = status.name.split('.').pop().toLowerCase()
	if (status.name !== file.name || !isThumbnailFormat(extension)) {
		return 'stale'
	}
	if (status.hasThumbnail) {
		await api.restore(file.id, status, signal)
		return 'ready'
	}
	if (status.size > MANUAL_BYTES) {
		return 'large'
	}
	const { mainFile, dependencies, missingFiles, budgetReached } = await api.load(
		file.id, status.name, extension, status.dir, { signal, budgetBytes: MANUAL_BYTES },
	)
	if (budgetReached) {
		return 'large'
	}
	if (missingFiles?.length) {
		return 'companion'
	}
	const buffer = await mainFile.arrayBuffer()
	signal.throwIfAborted()
	const png = await api.render({
		extension, buffer, additionalFiles: dependencies, name: status.name,
		profile: status.camera, manual: true,
	}, { signal, timeoutMs: MANUAL_MS })
	signal.throwIfAborted()
	const outcome = await api.upload(file.id, status.etag, png, status.camera?.revision)
	if (outcome === 'stored') {
		api.display(file.id, png)
		return 'created'
	}
	if (outcome === 'exists') {
		await api.restore(file.id, status, signal)
		return 'ready'
	}
	return { stale: 'stale', forbidden: 'denied' }[outcome] || 'failed'
}

export async function generateMissing(files, api, signal, report) {
	const items = [...new Map(files.map(file => [file.id, file])).values()]
	for (let start = 0; start < items.length && !signal.aborted; start += 50) {
		const batch = items.slice(start, start + 50)
		let statuses
		try {
			statuses = await api.status(batch.map(file => file.id))
		} catch {
			if (!signal.aborted) {
				for (const file of batch) {
					report(file, 'failed')
				}
			}
			continue
		}
		for (const file of batch) {
			if (signal.aborted) {
				return
			}
			report(file, 'running')
			const job = new AbortController()
			const cancel = () => job.abort()
			signal.addEventListener('abort', cancel, { once: true })
			const timer = setTimeout(cancel, MANUAL_MS)
			try {
				const result = await one(file, statuses.get(file.id), api, job.signal)
				report(file, result)
			} catch (error) {
				if (signal.aborted) {
					return
				}
				const type = {
					ThumbnailBudgetError: 'large',
					ThumbnailTooLargeError: 'complex',
					ThumbnailTimeoutError: 'timeout',
					ThumbnailEnvironmentError: 'browser',
				}[error.name]
				report(file, job.signal.aborted ? 'timeout' : (type || 'failed'))
			} finally {
				clearTimeout(timer)
				signal.removeEventListener('abort', cancel)
			}
		}
	}
}
