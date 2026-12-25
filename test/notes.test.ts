import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { demosOf, which } from '../web/src/components/showcase/which.ts'
import { editionOf, gists, isSmall, newer, parseNotes, unseen } from '../web/src/lib/notes.ts'

test('release notes: only what came after the version last seen', () => {
  const all = parseNotes('# Notes\n\n## Next\n\n- soon\n\n## 1.10.0 (May 1, 2026)\n<!-- tags: One, Two words -->\n\n- a\n\n### Chat\n\n- **b**\n  - c\n\n---\n\n### Empty\n\n## 1.9.1\n\n- c\n\n## 1.9.0\n\n- d\n')
  assert.deepEqual(all[0], { version: '1.10.0', date: 'May 1, 2026', tags: ['One', 'Two words'], parts: [{ title: null, points: [{ text: 'a', more: [] }] }, { title: 'Chat', points: [{ text: '**b**', more: ['c'] }] }] })
  const versions = (seen: string | null, now = '1.10.0') => unseen(all, now, seen).map(r => r.version)
  assert.deepEqual(versions('1.9.0'), ['1.10.0', '1.9.1'])
  assert.deepEqual(versions(null), ['1.10.0'])
  assert.deepEqual(versions('1.10.0'), [])
  assert.deepEqual([editionOf(all, '1.9.0')?.version, editionOf(all, '1.9.5')?.version, editionOf(all, '2.0.0')], ['1.9.0', '1.10.0', undefined])
  assert.deepEqual(gists(all[0]), ['b'])
  assert.equal(newer('1.9.0', '1.10.0'), false)
})
test('the release notes can be read, and are never ahead of the version', () => {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version, all = parseNotes(readFileSync('CHANGELOG.md', 'utf8'))
  assert.ok(all.every(r => r.date && r.parts.length))
  assert.equal(newer(all[0].version, version), false)
  assert.ok(all.every(r => r.parts.every((p, i) => !isSmall(p) || i === r.parts.length - 1)), 'bugfixes come last')
  assert.ok(all[0].tags.length >= 3, 'the newest edition needs its tags, see CLAUDE.md')
  assert.deepEqual(all.flatMap(r => r.tags.filter(t => !t || t.length > 20)), [], 'too long for a tag')
})
test('every part of the notes has a demo, and every demo is there', () => {
  const all = parseNotes(readFileSync('CHANGELOG.md', 'utf8')), parts = all.flatMap(r => r.parts.map(p => (p.title ? `${r.version}/${p.title}` : r.version)))
  assert.deepEqual(Object.keys(which).filter(k => !parts.includes(k)), [], 'no such part')
  assert.deepEqual(all.flatMap(r => r.parts.filter(p => !isSmall(p) && !demosOf(r.version, p.title).length).map(p => `${r.version}/${p.title}`)), [], 'add them to web/src/components/showcase/which.ts')
  const made = ['changes', 'basics', 'scenes'].map(f => readFileSync(`web/src/components/showcase/${f}.tsx`, 'utf8')).join('\n')
  for (const id of new Set(Object.values(which).flat())) assert.ok(new RegExp(`(^  ${id}: \\{ name|\\{ id: '${id}')`, 'm').test(made), id)
})
