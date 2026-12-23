import assert from 'node:assert/strict'
import { test } from 'node:test'
import { backspace, become, cut, indent, insert, marked, numbers, offsetOf, parse, plain, remove, restyle, shortcut, split, spotOf, words, write, type Line } from '../web/src/lib/note.ts'

const same = (s: string, to = s) => assert.equal(write(parse(s)), to, s)
test('what was written stays what it is', () => {
  for (const s of ['', 'Hello', 'a\n\nb\n', '# Big\n## Less\n### Small', '- one\n  - two\n- [ ] do\n- [x] done', '1. a\n2. b\n  1. c\n3. d', '> said', '---', '![Moon](pic:abcdef0123456789)', '![](pic:abcdef0123456789/s)', '**bold** and *slanted* and ~~gone~~ and `code`', '***both***', '**bold *and* more**', '[a link](https://example.com/a?b=c)', 'see https://example.com/x, ok', '2 * 3 * 4', 'a*b*c', 'a<i>b</i>c', 'a**b**c', '**', '** open', 'snake_case_name', '[x](javascript:1)', '`**not bold**`', '#tag', '-5 degrees', '1.5 litres']) same(s)
  same('1. a\n1. b', '1. a\n2. b'); same('**[a](https://a.example)** b', '[**a**](https://a.example) b'); same('* a', '- a'); same('- [X] a', '- [x] a'); same('a\r\nb', 'a\nb')
})
test('formats are found', () => {
  assert.deepEqual(parse('a **b** *c*')[0].runs, [{ t: 'a ' }, { t: 'b', b: true }, { t: ' ' }, { t: 'c', i: true }])
  assert.deepEqual(parse('2 * 3 * 4')[0].runs, [{ t: '2 * 3 * 4' }])
  assert.equal(parse('go https://a.example/b.')[0].runs[1].href, 'https://a.example/b')
  assert.equal(parse('[x](javascript:alert)')[0].runs[0].href, undefined)
  assert.deepEqual(parse('- [x] yes')[0], { k: 'todo', in: 0, done: true, runs: [{ t: 'yes' }] })
})
test('marked parts with spaces at their edges are written so they can be read again', () => {
  assert.equal(write([{ k: 'p', in: 0, runs: [{ t: 'a' }, { t: ' b ', b: true }, { t: 'c' }] }]), 'a **b** c')
  assert.equal(write([{ k: 'p', in: 0, runs: [{ t: 'one ', b: true }, { t: 'two', b: true, i: true }] }]), '**one *two***')
  const odd = write([{ k: 'p', in: 0, runs: [{ t: 'one ', b: true }, { t: 'two', b: true, i: true }] }]); assert.equal(plain(parse(odd)[0]), 'one two')
})
test('spots survive the way into Markdown and back', () => {
  const l = parse('# Hi **you**\n- [ ] a `b` c\n![m](pic:abcdef0123456789)\nend')
  l.forEach((x, line) => { for (let at = 0; at <= plain(x).length; at++) assert.deepEqual(spotOf(l, offsetOf(l, { line, at })), { line, at }, `${line}/${at}`) })
})
test('editing', () => {
  let e = split(parse('- one two'), { line: 0, at: 4 }); assert.equal(write(e.lines), '- one \n- two'); assert.deepEqual(e.caret, { line: 1, at: 0 })
  e = split(parse('- [x] a'), { line: 0, at: 1 }); assert.equal(write(e.lines), '- [x] a\n- [ ] ')
  assert.equal(write(split(e.lines, e.caret).lines), '- [x] a\n')
  assert.equal(write(split(parse('# Title'), { line: 0, at: 5 }).lines), '# Title\n')
  assert.equal(write(remove(parse('**bold one**\n- two *three*'), { line: 0, at: 4 }, { line: 1, at: 6 }).lines), '**bold**<i>ree</i>'); assert.deepEqual(parse('**bold**<i>ree</i>')[0].runs, [{ t: 'bold', b: true }, { t: 'ree', i: true }])
  assert.equal(write(backspace(parse('a\n- b'), 1).lines), 'a\nb'); assert.equal(write(backspace(parse('a\nb'), 1).lines), 'ab'); assert.equal(write(backspace(parse('---\nb'), 1).lines), 'b')
  e = insert(parse('ab'), { line: 0, at: 1 }, 'x\n- y\nz'); assert.equal(write(e.lines), 'ax\n- y\nzb'); assert.deepEqual(e.caret, { line: 2, at: 1 })
  assert.equal(write(insert(parse(''), { line: 0, at: 0 }, '# T\n- a').lines), '# T\n- a')
  assert.equal(write(insert(parse('ab'), { line: 0, at: 1 }, '![](pic:abcdef0123456789)').lines), 'a\n![](pic:abcdef0123456789)\nb')
  const a = { line: 0, at: 2 }, b = { line: 1, at: 1 }, two = restyle(parse('one\ntwo'), a, b, { b: true }); assert.equal(write(two), 'on**e**\n**t**wo'); assert.ok(marked(two, a, b, 'b')); assert.ok(!marked(two, { line: 0, at: 0 }, b, 'b'))
  assert.equal(write(become(parse('a\nb'), 0, 1, 'ol')), '1. a\n2. b'); assert.equal(write(become(parse('- a'), 0, 0, 'ul')), 'a')
  assert.equal(write(indent(parse('- a\n- b'), 1, 1, 1)), '- a\n  - b'); assert.equal(write(indent(parse('- a'), 0, 0, 1)), '- a'); assert.equal(write(indent(parse('p\n- a'), 1, 1, 1)), 'p\n- a')
  assert.deepEqual(numbers(parse('1. a\n- b\n1. c\nx\n1. d')), [1, null, 1, null, 1])
})
test('shortcuts while typing', () => {
  const t = (s: string, k: Line['k'] = 'p') => shortcut({ k, in: 0, runs: [{ t: s }] })?.line
  assert.equal(t('# ')!.k, 'h1'); assert.equal(t('## x')!.k, 'h2'); assert.equal(t('- a')!.k, 'ul'); assert.equal(t('[] a')!.k, 'todo'); assert.equal(t('[ ] a', 'ul')!.k, 'todo'); assert.equal(t('1. a')!.k, 'ol'); assert.equal(t('> a')!.k, 'quote'); assert.equal(t('#a'), undefined); assert.equal(t('-'), undefined)
  assert.equal(words('# A **b**\n![](pic:abcdef0123456789)\n- c'), 'A b c'); assert.deepEqual(cut([{ t: 'abc' }, { t: 'def', b: true }], 2, 4), [{ t: 'c' }, { t: 'd', b: true }])
})
