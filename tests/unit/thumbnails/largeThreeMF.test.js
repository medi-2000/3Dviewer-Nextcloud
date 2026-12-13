/* global expect, test */
import { Box3 } from 'three'
import { strToU8, zipSync } from 'three/examples/jsm/libs/fflate.module.js'
import { readLargeThreeMF } from '../../../src/thumbnails/largeThreeMF.js'

const parts = '<object id="3"><components><component objectid="1" p:path="/3D/Objects/stamp.model" transform="1 0 0 0 1 0 0 0 1 5 -4 1"/></components></object>'
const mesh = '<object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="2" y="0" z="0"/><vertex x="0" y="1" z="3"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>'
const model = (objects, items = '') => strToU8('<model xmlns="urn:core" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><resources>' + objects + '</resources><build>' + items + '</build></model>')
const archive = (body = mesh, component = parts) => zipSync({
	'3D/3dmodel.model': model(component, '<item objectid="3" transform="1 0 0 0 1 0 0 0 1 0 0 2"/>'),
	'3D/Objects/stamp.model': model(body),
}).buffer

test('small packages continue through the existing 3MF loader', () => {
	expect(readLargeThreeMF(archive())).toBeNull()
})

test('compact geometry preserves the component, build and Z-up transforms', () => {
	const root = readLargeThreeMF(archive(), 10)
	const box = new Box3().setFromObject(root)
	expect(box.min.x).toBeCloseTo(5)
	expect(box.max.x).toBeCloseTo(7)
	expect(box.min.y).toBeCloseTo(3)
	expect(box.max.y).toBeCloseTo(6)
	expect(box.min.z).toBeCloseTo(3)
	expect(root.children[0].geometry.index.count).toBe(3)
})

test('a numeric Bambu face_property keeps the indices and geometry intact', () => {
	const tagged = mesh.replace('v3="2"', 'v3="2" face_property="3"')
	const root = readLargeThreeMF(archive(tagged), 1)
	expect(Array.from(root.children[0].geometry.index.array)).toEqual([0, 1, 2])
	expect(() => readLargeThreeMF(archive(tagged.replace('face_property="3"', 'face_property="3" pid="1"')), 1)).toThrow()
})

test('invalid indices, missing objects and material data never produce a partial thumbnail', () => {
	expect(() => readLargeThreeMF(archive(mesh.replace('v3="2"', 'v3="9"')), 1)).toThrow()
	expect(() => readLargeThreeMF(archive(mesh, parts.replace('stamp.model', 'missing.model')), 1)).toThrow()
	expect(() => readLargeThreeMF(archive(mesh.replace('<triangle ', '<triangle pid="4" ')), 1)).toThrow()
})
