/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Some slicers emit millions of empty vertex and triangle elements. For a
 * manual thumbnail keep those as typed arrays, not an XML document per mesh.
 * Let the regular loader handle smaller packages and all their materials.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial } from 'three'
import { Unzip, UnzipInflate, unzipSync } from 'three/examples/jsm/libs/fflate.module.js'
import { MAX_XML_LENGTH, WorkerDOMParser } from './workerDomParser.js'
import { ThumbnailTooLargeError } from './errors.js'

const ROOT = '3D/3dmodel.model'
const MAX_BYTES = 512 * 1024 * 1024
const MAX_METADATA = 2 * 1024 * 1024
const MAX_POINTS = 4000000
const MAX_FACES = 7000000
const VERTEX = /^<vertex\s+x="([^"]{1,40})"\s+y="([^"]{1,40})"\s+z="([^"]{1,40})"\s*\/>$/
// Bambu Studio marks some faces with a numeric property. It does not change
// the three vertex indices. Continue to reject colour and texture references.
const FACE = /^<triangle\s+v1="(\d{1,9})"\s+v2="(\d{1,9})"\s+v3="(\d{1,9})"(?:\s+face_property="\d{1,10}")?\s*\/>$/

function ensure(ok) {
	if (!ok) {
		throw new ThumbnailTooLargeError('Unsupported or oversized 3MF mesh')
	}
}

function triples(Type) {
	let data = new Type(3072)
	let end = 0
	return {
		add(a, b, c) {
			if (end === data.length) {
				const next = new Type(data.length * 2)
				next.set(data)
				data = next
			}
			data[end++] = a
			data[end++] = b
			data[end++] = c
		},
		array: () => data.subarray(0, end),
	}
}

function meshReader(budget) {
	const decoder = new TextDecoder('utf-8', { fatal: true })
	const meshes = []
	let tail = ''
	let header = ''
	let points
	let indices
	let block = ''
	function token(tag) {
		if (block === 'vertices' && tag !== '</vertices>') {
			const v = VERTEX.exec(tag)
			ensure(v && ++budget.points <= MAX_POINTS)
			const x = Number(v[1])
			const y = Number(v[2])
			const z = Number(v[3])
			ensure(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1e12)
			points.add(x, y, z)
			return
		}
		if (block === 'triangles' && tag !== '</triangles>') {
			const f = FACE.exec(tag)
			ensure(f && ++budget.faces <= MAX_FACES)
			const a = Number(f[1])
			const b = Number(f[2])
			const c = Number(f[3])
			ensure(Math.max(a, b, c) < points.array().length / 3)
			indices.add(a, b, c)
			return
		}
		if (tag === '<mesh>') {
			ensure(!points && ++budget.meshes <= 256)
			points = triples(Float32Array)
			indices = triples(Uint32Array)
		} else if (tag === '<vertices>' || tag === '<triangles>') {
			ensure(points)
			block = tag.slice(1, -1)
		} else if (tag === '</vertices>' || tag === '</triangles>') {
			block = ''
		} else if (tag === '</mesh>') {
			ensure(points && indices.array().length)
			const geometry = new BufferGeometry()
			geometry.setAttribute('position', new BufferAttribute(points.array(), 3))
			geometry.setIndex(new BufferAttribute(indices.array(), 1))
			meshes.push(geometry)
			points = indices = null
		}
		ensure(!/^<!(?:DOCTYPE|ENTITY)/i.test(tag))
		budget.metadata += tag.length
		ensure(budget.metadata <= MAX_METADATA)
		header += tag
	}
	return (bytes, final) => {
		budget.bytes += bytes.byteLength
		ensure(budget.bytes <= MAX_BYTES)
		const input = tail + decoder.decode(bytes, { stream: !final })
		let start = 0
		for (let end = input.indexOf('>'); end !== -1; end = input.indexOf('>', start)) {
			ensure(end - start < 8192)
			token(input.slice(start, end + 1).trim())
			start = end + 1
		}
		tail = input.slice(start)
		ensure(tail.length < 8192)
		if (!final) {
			return null
		}
		ensure(!tail.trim() && !block && !points)
		const doc = new WorkerDOMParser().parseFromString(header, 'application/xml')
		ensure(doc.documentElement?.localName === 'model')
		const objects = new Map()
		let index = 0
		for (const node of doc.getElementsByTagName('object')) {
			const id = node.getAttribute('id')
			ensure(id && !objects.has(id) && !node.hasAttribute('pid'))
			objects.set(id, node.getElementsByTagName('mesh').length ? meshes[index++] : node)
		}
		ensure(index === meshes.length)
		return { objects, items: Array.from(doc.getElementsByTagName('item')) }
	}
}

function transform(node) {
	const raw = node.getAttribute('transform')
	if (!raw) {
		return new Matrix4()
	}
	const a = raw.trim().split(/\s+/).map(Number)
	ensure(a.length === 12 && a.every(Number.isFinite))
	return new Matrix4().set(
		a[0], a[3], a[6], a[9],
		a[1], a[4], a[7], a[10],
		a[2], a[5], a[8], a[11],
		0, 0, 0, 1,
	)
}

// A bounded reader for the ordinary, untextured mesh subset. No file is
// extracted to disk. References are looked up only in this archive.
export function readLargeThreeMF(buffer, threshold = MAX_XML_LENGTH) {
	const bytes = new Uint8Array(buffer)
	let large = false
	let total = 0
	let entries = 0
	unzipSync(bytes, {
		filter(file) {
			total += file.originalSize
			ensure(++entries <= 2048 && total <= MAX_BYTES)
			if (file.name.endsWith('.model') && file.originalSize > threshold) {
				large = true
			}
			return false
		},
	})
	if (!large) {
		return null
	}
	const parts = new Map()
	const budget = { bytes: 0, metadata: 0, points: 0, faces: 0, meshes: 0 }
	const zip = new Unzip((file) => {
		if (!file.name.endsWith('.model')) {
			return
		}
		ensure(parts.size < 256 && !parts.has(file.name))
		const read = meshReader(budget)
		parts.set(file.name, null)
		file.ondata = (error, data, final) => {
			if (error) {
				throw error
			}
			const part = read(data, final)
			if (part) {
				parts.set(file.name, part)
			}
		}
		file.start()
	})
	zip.register(UnzipInflate)
	const step = 16384
	for (let i = 0; i < bytes.length; i += step) {
		zip.push(bytes.subarray(i, i + step), i + step >= bytes.length)
	}
	const root = parts.get(ROOT)
	ensure(root?.items.length)
	const result = new Group()
	const material = new MeshStandardMaterial({ color: 0x999999, side: DoubleSide, flatShading: true })
	let count = 0
	let cost = 0
	function place(node, path, parent, depth) {
		ensure(++count <= 2048 && depth < 24)
		const ref = node.getAttributeNS('http://schemas.microsoft.com/3dmanufacturing/production/2015/06', 'path')
		const file = ref ? decodeURIComponent(ref.replace(/^\//, '')) : path
		const part = parts.get(file)?.objects.get(node.getAttribute('objectid'))
		ensure(part)
		const matrix = parent.clone().multiply(transform(node))
		if (part.isBufferGeometry) {
			cost += part.index.count / 3
			ensure(cost <= MAX_FACES)
			const mesh = new Mesh(part, material)
			mesh.matrixAutoUpdate = false
			mesh.matrix.copy(matrix)
			result.add(mesh)
		} else {
			const children = part.getElementsByTagName('component')
			ensure(children.length)
			for (const child of children) {
				place(child, file, matrix, depth + 1)
			}
		}
	}
	for (const item of root.items) {
		place(item, ROOT, new Matrix4(), 0)
	}
	ensure(result.children.length)
	result.rotation.x = -Math.PI / 2
	result.updateMatrixWorld(true)
	return result
}
