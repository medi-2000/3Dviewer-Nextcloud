/** SPDX-License-Identifier: AGPL-3.0-or-later */
import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { printPreviewProfile } from './printPreview.js'

export async function loadPrintAppearance() {
	try {
		const { data } = await axios.get(generateUrl('/apps/threedviewer/print-appearance'), { timeout: 5000 })
		return printPreviewProfile(data?.appearance)
	} catch {
		return printPreviewProfile()
	}
}
