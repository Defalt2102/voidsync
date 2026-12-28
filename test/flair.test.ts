import assert from 'node:assert/strict'
import test from 'node:test'
import { FLAIR, readFlair, SLOTS, writeFlair } from '../shared/flair.ts'

test('what people wear survives being written down, and nothing unknown gets in', () => {
  for (const s of SLOTS) for (const kind of Object.keys(FLAIR[s])) assert.equal(writeFlair(readFlair(`${s}:${kind}:0a1b2c`)), `${s}:${kind}:0a1b2c`)
  assert.deepEqual(readFlair('deco:moons:8b5cf6,name:nebula:ff77aa'), { deco: { kind: 'moons', color: '#8b5cf6' }, name: { kind: 'nebula', color: '#ff77aa' } })
  for (const bad of [null, '', 'deco', 'deco:constructor:8b5cf6', '__proto__:moons:8b5cf6', 'deco:moons:red;}', 'name:moons:8b5cf6']) assert.deepEqual(readFlair(bad), {})
  // The server takes at most 200 characters.
  assert.ok(SLOTS.map(s => `${s}:${Object.keys(FLAIR[s]).sort((a, b) => b.length - a.length)[0]}:ffffff`).join(',').length < 200)
})
