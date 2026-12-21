import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { newer, parseNotes, unseen } from '../web/src/lib/notes.ts'

test('release notes: only what came after the version last seen', () => {
  const all = parseNotes('# Notes\n\n## 1.10.0\n\n- a\n\n### Chat\n\n- **b**\n  - c\n\n---\n\n### Empty\n\n## 1.9.1\n\n- c\n\n## 1.9.0\n\n- d\n')
  assert.deepEqual(all[0], { version: '1.10.0', parts: [{ title: null, points: [{ text: 'a', more: [] }] }, { title: 'Chat', points: [{ text: '**b**', more: ['c'] }] }] })
  const versions = (seen: string | null, now = '1.10.0') => unseen(all, now, seen).map(r => r.version)
  assert.deepEqual(versions('1.9.0'), ['1.10.0', '1.9.1'])
  assert.deepEqual(versions(null), ['1.10.0'])
  assert.deepEqual(versions('1.10.0'), [])
  assert.equal(newer('1.9.0', '1.10.0'), false)
})
test('this version has release notes', () => {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  assert.ok(parseNotes(readFileSync('CHANGELOG.md', 'utf8')).find(r => r.version === version)?.parts.length)
})
