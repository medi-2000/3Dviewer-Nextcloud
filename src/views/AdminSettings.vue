<template>
	<NcSettingsSection
		:name="t('threedviewer', 'Embedding')"
		:description="t('threedviewer', 'Show public links to 3D files on other websites, such as a shop or a blog. Only the sites listed here can show them; with none listed, embedding is off.')">
		<div class="embed-admin">
			<label for="threedviewer-embed-origins" class="embed-admin-label">
				{{ t('threedviewer', 'Sites allowed to embed') }}
			</label>
			<textarea id="threedviewer-embed-origins"
				v-model="text"
				class="embed-admin-origins"
				rows="4"
				spellcheck="false"
				autocomplete="off"
				aria-describedby="threedviewer-embed-origins-hint" />
			<p id="threedviewer-embed-origins-hint" class="embed-admin-hint">
				{{ t('threedviewer', 'One site per line, such as https://shop.example.com. Only https addresses are accepted, and http://localhost for testing. Anyone can see this list: browsers are sent it with every embed.') }}
			</p>
			<p v-if="invalid.length" role="alert" class="embed-admin-invalid">
				{{ t('threedviewer', 'Not a site address: {entries}', { entries: invalid.join(', ') }) }}
			</p>
			<div class="embed-admin-actions">
				<NcButton :disabled="saving" @click="save">
					{{ t('threedviewer', 'Save') }}
				</NcButton>
				<p role="status" class="embed-admin-status">
					{{ statusText }}
				</p>
			</div>
			<h3 class="embed-admin-heading">
				{{ t('threedviewer', 'Web server') }}
			</h3>
			<p class="embed-admin-hint">
				{{ t('threedviewer', 'If embedded models stay blank, check your web server. The embed page sends frame-ancestors, which browsers obey instead of X-Frame-Options, so the X-Frame-Options header Nextcloud\'s own setup adds does no harm. A Content-Security-Policy header that your web server adds itself is obeyed as well: remove its frame-ancestors for /apps/threedviewer/embed/.') }}
			</p>
		</div>
	</NcSettingsSection>
	<NcSettingsSection name="Print model thumbnails (STL / 3MF)"
		description="Shared appearance for newly generated thumbnails. Existing previews remain untouched.">
		<div class="embed-admin">
			<label>View
				<select v-model="appearance.view">
					<option value="top">Top</option>
					<option value="isometric">Isometric</option>
					<option value="front">Front</option>
					<option value="right">Right</option>
				</select>
			</label>
			<label>Model color <input v-model="appearance.color" type="color"></label>
			<label><input v-model="transparent" type="checkbox"> Transparent background</label>
			<label v-if="!transparent">Background color <input v-model="backgroundColor" type="color"></label>
			<label>Lighting {{ appearance.light }}% <input v-model.number="appearance.light"
				type="range"
				min="50"
				max="200"></label>
			<label>Relief {{ appearance.relief }}% <input v-model.number="appearance.relief"
				type="range"
				min="0"
				max="200"></label>
			<label>Padding {{ appearance.padding }}% <input v-model.number="appearance.padding"
				type="range"
				min="2"
				max="20"></label>
			<NcButton :disabled="savingAppearance || !appearanceLoaded" @click="saveAppearance">
				{{ t('threedviewer', 'Save') }}
			</NcButton>
			<p role="status">{{ appearanceStatus }}</p>
		</div>
	</NcSettingsSection>
</template>

<script>
import { NcSettingsSection, NcButton } from '@nextcloud/vue'
import { generateUrl } from '@nextcloud/router'
import axios from '@nextcloud/axios'
import { printPreviewProfile } from '../thumbnails/printPreview.js'
import { readInitialState } from '../utils/initialState.js'

/**
 * The admin's Embedding section: the sites allowed to show public links in a frame.
 * The server normalises and checks each line; what it stored is shown back.
 */
export default {
	name: 'AdminSettings',

	components: { NcSettingsSection, NcButton },

	data() {
		const origins = readInitialState('embed-admin')?.origins
		return {
			text: Array.isArray(origins) ? origins.join('\n') : '',
			saving: false,
			// '', 'saved', 'off' or 'failed'
			status: '',
			invalid: [],
			appearance: printPreviewProfile(),
			transparent: true,
			backgroundColor: '#ffffff',
			appearanceLoaded: false,
			savingAppearance: false,
			appearanceStatus: '',
		}
	},

	async mounted() {
		try {
			const { data } = await axios.get(generateUrl('/apps/threedviewer/print-appearance'))
			this.setAppearance(data.appearance)
			this.appearanceLoaded = true
		} catch {
			this.appearanceStatus = 'Could not load thumbnail settings.'
		}
	},

	computed: {
		statusText() {
			switch (this.status) {
			case 'saved':
				return this.t('threedviewer', 'Saved')
			case 'off':
				return this.t('threedviewer', 'Embedding is off')
			case 'failed':
				return this.t('threedviewer', 'Couldn\'t save the list')
			default:
				return ''
			}
		},
	},

	methods: {
		setAppearance(raw) {
			this.appearance = printPreviewProfile(raw)
			this.transparent = this.appearance.background === 'transparent'
			this.backgroundColor = this.transparent ? '#ffffff' : this.appearance.background
		},
		async saveAppearance() {
			this.savingAppearance = true
			try {
				const appearance = { ...this.appearance, background: this.transparent ? 'transparent' : this.backgroundColor }
				const { data } = await axios.put(generateUrl('/apps/threedviewer/print-appearance'), { appearance })
				this.setAppearance(data.appearance)
				this.appearanceStatus = this.t('threedviewer', 'Saved')
			} catch {
				this.appearanceStatus = 'Could not save thumbnail settings.'
			} finally {
				this.savingAppearance = false
			}
		},
		async save() {
			const origins = this.text.split('\n').map((line) => line.trim()).filter(Boolean)
			this.saving = true
			this.status = ''
			this.invalid = []
			try {
				const { data } = await axios.put(generateUrl('/apps/threedviewer/admin/embed-origins'), { origins })
				this.text = data.origins.join('\n')
				this.status = data.origins.length ? 'saved' : 'off'
			} catch (error) {
				const invalid = error?.response?.status === 400 ? error.response.data?.invalid : null
				this.invalid = Array.isArray(invalid) ? invalid : []
				this.status = 'failed'
			} finally {
				this.saving = false
			}
		},
	},
}
</script>

<style scoped>
.embed-admin {
	display: flex;
	flex-direction: column;
	gap: 8px;
	max-width: 800px;
}

.embed-admin p,
.embed-admin h3 {
	margin: 0;
}

.embed-admin-label {
	font-weight: bold;
}

.embed-admin-origins {
	width: 100%;
	min-height: 6em;
	font-family: var(--tdv-font-mono);
}

.embed-admin-hint {
	color: var(--tdv-color-text-secondary);
}

.embed-admin-invalid {
	color: var(--tdv-color-error);
}

.embed-admin-actions {
	display: flex;
	align-items: center;
	gap: 12px;
}

.embed-admin .embed-admin-heading {
	margin-top: 12px;
	font-size: 1em;
	font-weight: bold;
}
</style>
