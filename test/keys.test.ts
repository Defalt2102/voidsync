import assert from 'node:assert/strict'
import { test } from 'node:test'
import { comboOf, unfit } from '../web/src/lib/capture/keys.ts'

const press = (code: string, key: string, mods = '') => comboOf({ code, key, ctrlKey: mods.includes('c'), altKey: mods.includes('a'), shiftKey: mods.includes('s'), metaKey: false })
test('keys are named the way people and Windows know them', () => {
  assert.equal(press('KeyN', 'n', 'a'), 'Alt+N')
  // A German keyboard has Z where others have Y.
  assert.equal(press('KeyY', 'z', 'cs'), 'Ctrl+Shift+Z')
  // Alt makes another letter of it on a Mac.
  assert.equal(press('KeyN', 'Dead', 'a'), 'Alt+N')
  assert.equal(press('AltLeft', 'Alt', 'a'), null)
  assert.equal(press('F8', 'F8'), 'F8')
})
test('keys that would get in the way are refused', () => {
  for (const k of ['N', 'Shift+N', 'Ctrl+C', 'Ctrl+K']) assert.ok(unfit(k, false), k)
  assert.ok(unfit('Ctrl+N', true)); assert.equal(unfit('Ctrl+N', false), null)
  for (const k of ['Alt+N', 'F8', 'Ctrl+Shift+Space']) assert.equal(unfit(k, true), null, k)
})
