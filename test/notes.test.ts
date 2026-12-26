import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { edition, next } from '../scripts/edition.ts'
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
  assert.ok(all[0].tags.length >= 3, 'the newest edition needs its tags, see docs/releasing.md')
  assert.deepEqual(all.flatMap(r => r.tags.filter(t => !t || t.length > 20)), [], 'too long for a tag')
})
test('what waits under "Next" becomes an edition', () => {
  const md = '# Patch notes\n\n## Next\n\n### Chat\n- **A $& b**\n\n## 1.0.0 (May 1, 2026)\n\n- c\n', out = edition(md, '1.1.0', ['A', 'B', 'C'], new Date(2026, 11, 26))
  assert.equal(out, '# Patch notes\n\n## 1.1.0 (December 26, 2026)\n<!-- tags: A, B, C -->\n\n### Chat\n- **A $& b**\n\n## 1.0.0 (May 1, 2026)\n\n- c\n')
  assert.equal(next(out), '')
  assert.equal(next('## Next\n\n- last'), '- last')
  assert.throws(() => edition(out, '1.2.0', ['A', 'B', 'C'], new Date()), /Nothing waits/)
  assert.throws(() => edition(md, '1.1.0', ['A', 'B', 'x'.repeat(21)], new Date()), /Too long/)
})
