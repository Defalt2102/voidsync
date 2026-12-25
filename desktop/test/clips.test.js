import assert from 'node:assert/strict'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { clips, MOST } from '../src/clips.js'

function setUp() {
  let types = {}
  const board = {
    read: async () => (Object.keys(types).length ? [{ types: Object.keys(types), getType: async t => new Blob([types[t]]) }] : []),
    readText: async () => types['text/plain'] ?? '', writeText: async t => { types = { 'text/plain': t } }, write: async () => {},
  }
  const dir = join(mkdtempSync(join(tmpdir(), 'clips-')), 'shelf')
  const shelf = clips({ clipboard: board, dir, picture: () => ({ thumb: 'x', w: 1, h: 1 }), every: 1e9 })
  return { shelf, dir, put: async t => { types = t; await shelf.look() } }
}
const later = () => new Promise(r => setTimeout(r, 20))
test('the shelf keeps what was copied, but nothing from before and nothing secret', async () => {
  const { shelf, dir, put } = setUp()
  await put({ 'text/plain': 'nobody asked for this' })
  assert.equal(shelf.list().length, 0)
  shelf.turn(true); await later()
  assert.equal(shelf.list().length, 0)
  await put({ 'text/plain': 'one' }); await put({ 'text/plain': 'one' }); await put({ 'text/plain': 'two' }); await put({ 'text/plain': 'one' })
  assert.deepEqual(shelf.list().map(c => c.text), ['one', 'two'])
  await put({ 'text/plain': 'hunter2', 'electron application/osclipboard;format="ExcludeClipboardContentFromMonitorProcessing"': '1' })
  await put({ 'text/plain': 'hunter3', 'electron application/osclipboard;format="CanIncludeInClipboardHistory"': Buffer.from([0, 0, 0, 0]) })
  assert.equal(shelf.list().length, 2)
  await put({ 'image/png': 'png' })
  const [pic] = shelf.list()
  assert.equal(pic.kind, 'image')
  assert.ok(existsSync(shelf.file(pic.id)))
  for (let i = 0; i < 30; i++) await put({ 'text/plain': `n${i}` })
  assert.equal(shelf.list().length, MOST)
  shelf.turn(false)
  assert.deepEqual([shelf.list().length, existsSync(dir)], [0, false])
})
