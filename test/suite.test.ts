/** The dev suite's file: only what's known gets in, and it finds its way into the source. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { locate, put } from '../scripts/suite.ts'
import { check, FORMAT, inWords, safeSelector, safeValue, toChange, type Change } from '../shared/suite.ts'
import { fitting, knob, KNOBS, turn } from '../web/src/lib/knobs.ts'

const style = (set: object, more = {}) => toChange({ id: 'a', kind: 'style', at: '.app-you', when: '', where: 'both', set, ...more })
test('values that load, end or run something never get in', () => {
  for (const v of ['url(https://a.b/c)', 'URL ( x )', 'red; } body { color: red', 'image-set("x" 1x)', '</style>', '\\75rl(x)', '/* */ red', 'src("x")', '', 5, null]) assert.equal(safeValue(v), false, String(v))
  for (const v of ['#ff0000', 'var(--accent)', '0 0 18px var(--accent)', 'calc(1px + 2em)', '10px 4px']) assert.ok(safeValue(v), v)
  for (const v of ['a { }', '</style>', '@import', '']) assert.equal(safeSelector(v), false, v)
  assert.equal(style({ background: 'url(x)' }), null); assert.equal(style({ behavior: 'red' }), null)
  assert.deepEqual((style({ color: 'red', content: '"x"' }) as any).set, { color: 'red' })
})
test('a file keeps what’s known and says how much wasn’t', () => {
  const good: Change[] = [{ id: 'k', kind: 'knob', knob: 'snap', to: 12 }, { id: 't', kind: 'text', from: 'Friends', to: 'People' }, { id: 'r', kind: 'rule', trigger: { on: 'key', key: 'Alt+K' }, do: { id: 'open', with: 'radio' }, instead: true }, { id: 'n', kind: 'note', text: 'More planets' }]
  const { file, dropped } = check(JSON.parse(JSON.stringify({ format: FORMAT, version: 1, app: '1.0.0', made: '', changes: [...good, good[0], { id: 'x', kind: 'script', run: 'alert(1)' }, { id: 'y', kind: 'rule', trigger: { on: 'click', at: 'a' }, do: { id: 'eval', with: 'x' } }, { id: 'z', kind: 'rule', trigger: { on: 'start' }, do: { id: 'open', with: '../x' } }, null] })))
  assert.deepEqual(file.changes, good); assert.equal(dropped, 5)
  assert.equal(inWords(good[2]), 'Alt+K: Open a block, or add it: radio, instead of the usual')
  for (const bad of [null, {}, { format: 'x', changes: [] }, { format: FORMAT, version: 2, changes: [] }]) assert.throws(() => check(bad))
})
test('knobs stay within what makes sense', () => {
  assert.equal(new Set(KNOBS.map(k => k.id)).size, KNOBS.length)
  for (const k of KNOBS) if (typeof k.value === 'number') assert.ok(k.min! <= k.value && k.value <= k.max!, k.id)
  assert.equal(fitting('snap', 999), 40); assert.equal(fitting('snap', true), undefined); assert.equal(fitting('nothing', 1), undefined)
  turn({ snap: 20, nothing: 4 }); assert.equal(knob('snap'), 20); turn({}); assert.equal(knob('snap'), 7)
})
test('every knob is used somewhere', () => {
  const used = new Set<string>()
  for (const f of ['components/flair/Effect', 'components/app/Blocks', 'components/app/Pane', 'components/SaveButton', 'components/Hint', 'components/BlockFrame', 'components/Tour', 'components/Cursors', 'components/QuickSearch', 'blocks/ArtWall'].map(f => `${f}.tsx`).concat(['lib/spring', 'lib/closer', 'components/app/places', 'state/ui', 'state/pings', 'lib/wheelZoom', 'lib/dots', 'lib/rest', 'lib/pins', 'lib/freight', 'lib/menu', 'lib/dive'].map(f => `${f}.ts`))) for (const m of readFileSync(new URL(`../web/src/${f}`, import.meta.url), 'utf8').matchAll(/'([a-z]+(?:-[a-z]+)*)'/g)) used.add(m[1])
  assert.deepEqual(KNOBS.filter(k => !used.has(k.id)).map(k => k.id), [])
})
test('it finds the source, and writes what’s only a value', () => {
  assert.match(locate({ id: 'a', kind: 'knob', knob: 'snap', to: 1 })[0], /knobs\.ts:\d+$/); assert.ok(locate(style({ color: 'red' })!).some(p => /app-mode\.css/.test(p)))
  const texts = Object.fromEntries(['web/src/lib/knobs.ts', 'web/src/blocks/meta.ts'].map(f => [f, readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')]))
  const done = put([{ id: 'k', kind: 'knob', knob: 'snap', to: 12 }, { id: 'b', kind: 'block', block: 'note', set: { name: "Mira's $& note", w: 312 } }, { id: 'c', kind: 'block', block: 'radio', set: { h: 600, hidden: true } }], texts)
  assert.deepEqual([...done], ['k', 'b']); assert.match(texts['web/src/lib/knobs.ts'], /id: 'snap',.* value: 12,/); assert.match(texts['web/src/blocks/meta.ts'], /note: \{ name: 'Mira’s \$& note', .* w: 312, h: 240, minW: 168/); assert.match(texts['web/src/blocks/meta.ts'], /radio: \{.* h: 600, minW/)
})
