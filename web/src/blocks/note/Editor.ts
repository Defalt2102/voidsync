/**
 * The page someone writes a note on. It shows lines from lib/note.ts. The browser types into them; whatever goes across lines
 * or changes how they look is done to the lines first and then shown, so what's on the screen is always what's kept.
 */
import { merge, splices } from '../../../../shared/merge.ts'
import { backspace, become, cut, empty, indent, insert, listy, marked, MAX_NOTE, numbers, offsetOf, parse, parseRuns, plain, remove, restyle, shortcut, solid, split, spotOf, tidy, write, writeRuns, type Edit, type Kind, type Line, type Mark, type Run, type Spot } from '../../lib/note.ts'

export interface Style { k: Kind; b: boolean; i: boolean; s: boolean; c: boolean; href?: string; /** Text is selected. */ some: boolean }
export interface Shown { src?: string; covered?: boolean; note?: string; title?: string; ratio?: number }
interface Step { was: string; is: string; at: number; t: number; typed?: boolean }
const TAGS = { b: 'b', i: 'i', s: 's', c: 'code' } as const
const key = (l: Line) => JSON.stringify(l)

export class Editor {
  root: HTMLElement; lines: Line[] = [empty()]
  onText: (text: string) => void = () => {}
  onStyle: (s: Style | null) => void = () => {}
  onFull: () => void = () => {}
  pic: (id: string) => Shown = () => ({})
  private els: HTMLElement[] = []
  private last: [Spot, Spot] = [{ line: 0, at: 0 }, { line: 0, at: 0 }]
  /** How the next letter looks, if not like the one before it. */
  private next: { at: Spot; style: Omit<Run, 't'> } | null = null
  private past: Step[] = []; private future: Step[] = []
  private composing = false; private late: { was: string; text: string } | null = null
  private off: (() => void)[] = []

  constructor(root: HTMLElement) {
    this.root = root
    const on = <K extends keyof HTMLElementEventMap>(what: K, fn: (e: HTMLElementEventMap[K]) => void) => { root.addEventListener(what, fn); this.off.push(() => root.removeEventListener(what, fn)) }
    on('beforeinput', e => this.beforeInput(e as InputEvent)); on('input', () => { if (!this.composing) this.read() }); on('keydown', e => this.key(e)); on('paste', e => this.paste(e))
    on('compositionstart', () => { const [a, b] = this.range(); if (a.line !== b.line) this.apply(remove(this.lines, a, b)); this.composing = true })
    on('compositionend', () => { this.composing = false; this.read(); const l = this.late; this.late = null; if (l) { const t = merge(l.was, this.text(), l.text); this.setText(t); if (t !== l.text) this.onText(t) } })
    on('copy', e => this.copy(e)); on('cut', e => { if (this.copy(e)) { const [a, b] = this.range(); this.apply(remove(this.lines, a, b)) } })
    on('dragstart', e => { if (!(e.target as Element).closest?.('.pic')) e.preventDefault() })
    on('mousedown', e => this.press(e)); on('blur', () => this.onStyle(null))
    const moved = () => { if (this.focused()) { this.last = this.range(); this.tell() } }
    document.addEventListener('selectionchange', moved); this.off.push(() => document.removeEventListener('selectionchange', moved))
    this.draw(this.lines, true)
  }
  close() { this.off.forEach(f => f()) }
  focused = () => this.root === document.activeElement
  text = () => write(this.lines)

  /* ---------- Showing ---------- */

  private build(l: Line): HTMLElement {
    const el = document.createElement('div')
    el.className = `ln ${l.k}${l.done ? ' done' : ''}${l.size ? ` ${l.size}` : ''}`
    if (l.in) el.style.setProperty('--in', String(l.in))
    if (solid(l.k)) el.contentEditable = 'false'
    if (l.k === 'hr') el.append(document.createElement('hr'))
    if (l.k === 'pic') { el.dataset.pic = l.pic; el.append(document.createElement('img')); this.showPic(el) }
    if (!solid(l.k)) { for (const r of l.runs) el.append(this.piece(r)); if (!l.runs.length) el.append(document.createElement('br')) }
    return el
  }
  private piece(r: Run): Node {
    let n: Node = document.createTextNode(r.t)
    for (const m of ['c', 's', 'i', 'b'] as const) if (r[m]) { const e = document.createElement(TAGS[m]); e.append(n); n = e }
    if (r.href) { const a = document.createElement('a'); a.href = r.href; a.target = '_blank'; a.rel = 'noreferrer'; a.title = r.href; if (r.href === r.t) a.dataset.auto = ''; a.append(n); n = a }
    return n
  }
  private showPic(el: HTMLElement) {
    const img = el.querySelector('img')!, s = this.pic(el.dataset.pic!)
    if (s.src) { if (img.getAttribute('src') !== s.src) img.src = s.src } else img.removeAttribute('src')
    img.alt = s.title ?? ''; img.draggable = !!s.src && !s.covered; img.referrerPolicy = 'no-referrer'
    if (s.ratio) img.style.aspectRatio = String(s.ratio)
    el.classList.toggle('covered', !!s.covered)
    if (s.note) el.dataset.note = s.note; else delete el.dataset.note
  }
  showPics() { for (const el of this.els) if (el.dataset.pic) this.showPic(el) }
  /** Only touches lines that are different. */
  private draw(lines: Line[], all = false) {
    const old = this.lines, els = this.els
    let a = 0, z = 0
    if (!all) {
      while (a < old.length && a < lines.length && (old[a] === lines[a] || key(old[a]) === key(lines[a]))) a++
      while (z < old.length - a && z < lines.length - a && (old[old.length - 1 - z] === lines[lines.length - 1 - z] || key(old[old.length - 1 - z]) === key(lines[lines.length - 1 - z]))) z++
    } else this.root.replaceChildren()
    // Only ticked: the same element, so the checkbox can move.
    const ticked = !all && old.length === lines.length && lines.slice(a, lines.length - z).every((l, i) => l.k === 'todo' && key({ ...l, done: true }) === key({ ...old[a + i], done: true }))
    if (ticked) { for (let i = a; i < lines.length - z; i++) els[i].classList.toggle('done', !!lines[i].done); this.lines = lines; return }
    const fresh = lines.slice(a, lines.length - z).map(l => this.build(l)), after = all ? null : els[els.length - z] ?? null
    if (!all) for (const e of els.slice(a, els.length - z)) e.remove()
    for (const e of fresh) this.root.insertBefore(e, after)
    this.els = [...els.slice(0, a), ...fresh, ...(z && !all ? els.slice(-z) : [])]; this.lines = lines
    this.count()
  }
  private count() {
    numbers(this.lines).forEach((n, i) => { const e = this.els[i]; if (n) { if (e.dataset.n !== `${n}.`) e.dataset.n = `${n}.` } else if (e.dataset.n) delete e.dataset.n })
    this.root.classList.toggle('nothing', this.lines.length === 1 && this.lines[0].k === 'p' && !plain(this.lines[0]))
  }

  /* ---------- Where the caret is ---------- */

  private spot(node: Node | null, at: number): Spot {
    if (!node || !this.root.contains(node)) return this.last[0]
    if (node === this.root) return at >= this.els.length ? { line: this.els.length - 1, at: plain(this.lines.at(-1)!).length } : { line: at, at: 0 }
    let el = node
    while (el.parentNode !== this.root) el = el.parentNode!
    const line = this.els.indexOf(el as HTMLElement)
    if (line < 0) return this.last[0]
    if (solid(this.lines[line].k)) return { line, at: 0 }
    const r = document.createRange()
    r.setStart(el, 0); r.setEnd(node, at)
    return { line, at: r.toString().length }
  }
  range(): [Spot, Spot] {
    const s = getSelection()
    if (!s?.rangeCount || !this.root.contains(s.anchorNode)) return this.last
    const r = s.getRangeAt(0), a = this.spot(r.startContainer, r.startOffset)
    let b = r.collapsed ? a : this.spot(r.endContainer, r.endOffset)
    // A picture that's selected as a whole ends before what follows it.
    if (!r.collapsed && r.endContainer === this.root && r.endOffset > 0 && b.at === 0 && b.line === r.endOffset) b = { line: b.line - 1, at: plain(this.lines[b.line - 1]).length }
    return [a, b]
  }
  private point({ line, at }: Spot): [Node, number] {
    const el = this.els[line]
    if (solid(this.lines[line].k)) return [this.root, line]
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let left = at, n: Node | null, end: Node | null = null
    while ((n = w.nextNode())) { const size = n.nodeValue!.length; if (left <= size) return [n, left]; left -= size; end = n }
    return end ? [end, end.nodeValue!.length] : [el, 0]
  }
  place(a: Spot, b = a) {
    const fit = (s: Spot): Spot => { const line = Math.max(0, Math.min(this.lines.length - 1, s.line)); return { line, at: Math.max(0, Math.min(plain(this.lines[line]).length, s.at)) } }
    this.last = [fit(a), fit(b)]
    const s = getSelection(), [n, i] = this.point(this.last[0]), one = solid(this.lines[this.last[0].line].k) && this.last[0].line === this.last[1].line, [m, k] = one ? [this.root, i + 1] as const : this.point(this.last[1])
    if (!this.focused()) this.root.focus({ preventScroll: true })
    s?.setBaseAndExtent(n, i, m, k)
    const el = this.els[this.last[1].line], box = this.root.getBoundingClientRect(), r = el.getBoundingClientRect()
    if (r.bottom > box.bottom - 40 || r.top < box.top) el.scrollIntoView({ block: 'nearest' })
    this.tell()
  }
  private style(): Style {
    const [a, b] = this.last, l = this.lines[a.line] ?? this.lines[0], some = a.line !== b.line || a.at !== b.at
    if (some) return { k: l.k, b: marked(this.lines, a, b, 'b'), i: marked(this.lines, a, b, 'i'), s: marked(this.lines, a, b, 's'), c: marked(this.lines, a, b, 'c'), href: cut(l.runs, a.at, a.line === b.line ? b.at : Infinity)[0]?.href, some }
    const near = this.next && this.next.at.line === a.line && this.next.at.at === a.at ? this.next.style : a.at ? cut(l.runs, a.at - 1, a.at)[0] : cut(l.runs, 0, 1)[0]
    return { k: l.k, b: !!near?.b, i: !!near?.i, s: !!near?.s, c: !!near?.c, href: near?.href, some }
  }
  private tell() { if (this.next && (this.next.at.line !== this.last[0].line || this.next.at.at !== this.last[0].at)) this.next = null; this.onStyle(this.style()) }

  /* ---------- Changing ---------- */

  /** Shows new lines, remembers the step, and says so. */
  private apply(e: Edit, typing = false) {
    const was = this.text(), at = offsetOf(this.lines, this.last[0]), old = this.lines
    this.draw(e.lines)
    const is = this.text()
    if (is.length > MAX_NOTE && is.length > was.length) { this.draw(old); this.place(this.last[0]); return this.onFull() }
    this.place(e.caret, e.to)
    if (is !== was) { this.note(was, is, at, typing); this.onText(is) }
  }
  private note(was: string, is: string, at: number, typing: boolean) {
    const top = this.past.at(-1), t = Date.now()
    // What someone else wrote in between isn't part of the step.
    if (typing && top?.typed && t - top.t < 700) { if (top.is !== was) top.was = merge(top.is, top.was, was); top.is = is; top.t = t } else this.past.push({ was, is, at, t, typed: typing })
    if (this.past.length > 200) this.past.shift()
    this.future = []
  }
  /** Takes back only what was done here. What others wrote since then stays. */
  private turn(from: Step[], to: Step[]) {
    const s = from.pop()
    if (!s) return
    const now = this.text(), next = merge(s.is, s.was, now)
    to.push({ was: now, is: next, at: offsetOf(this.lines, this.last[0]), t: 0 })
    this.draw(parse(next)); this.place(spotOf(this.lines, Math.min(s.at, next.length)))
    if (next !== now) this.onText(next)
  }
  undo() { this.turn(this.past, this.future) }
  redo() { this.turn(this.future, this.past) }

  /** Someone else's version, or one from another tab. The caret stays with the words around it. */
  setText(text: string) {
    if (this.composing) { this.late = { was: this.late?.was ?? this.text(), text }; return }
    const was = this.text()
    if (text === was) return
    let [a, b] = this.last.map(s => offsetOf(this.lines, s))
    // A new line below the one being written stays below it.
    const follow = (o: number) => { let by = 0; for (const s of splices(was, text)) { if (s.at === o && s.end === o && s.put.startsWith('\n')) break; if (s.end <= o) by += s.put.length - (s.end - s.at); else if (s.at < o) return s.at + by } return o + by }
    a = follow(a); b = follow(b)
    const here = this.focused()
    this.draw(parse(text))
    this.last = [spotOf(this.lines, a), spotOf(this.lines, b)]
    if (here) this.place(...this.last)
  }

  /** What the browser typed. */
  private read() {
    const [here] = this.range(), same = this.root.childNodes.length === this.els.length && this.els.every((e, i) => this.root.childNodes[i] === e)
    const was = this.text(), at = offsetOf(this.lines, this.last[0])
    if (!same) {
      // Some keyboards split or join lines without asking.
      const list = [...this.root.childNodes].map((n): Line => { const i = this.els.indexOf(n as HTMLElement); if (i >= 0 && solid(this.lines[i].k)) return this.lines[i]; const k = n instanceof HTMLElement ? n.className.match(/\b(h[123]|ul|ol|todo|quote)\b/)?.[1] as Kind | undefined : undefined; return { k: k ?? 'p', in: n instanceof HTMLElement ? +n.style.getPropertyValue('--in') || 0 : 0, ...(k === 'todo' && { done: (n as HTMLElement).classList.contains('done') && i >= 0 }), runs: this.runs(n) } })
      const s = getSelection(), top = s?.anchorNode && s.anchorNode !== this.root ? [...this.root.childNodes].findIndex(n => n.contains(s.anchorNode)) : 0
      this.draw(list.length ? list : [empty()], true)
      this.place({ line: Math.max(0, top), at: s?.anchorOffset ?? 0 })
    } else {
      const i = here.line, l: Line = { ...this.lines[i], runs: this.runs(this.els[i]) }
      const short = shortcut(l)
      if (short) { this.set(i, l); this.swap(i, short.line, Math.max(0, here.at - short.ate)) }
      else {
        const read = parseRuns(writeRuns(l.runs).md), links = (r: Run[]) => r.filter(x => x.href).map(x => x.t + x.href).join('\n'), text = plain(l)
        if (read.map(r => r.t).join('') !== text || links(read) !== links(l.runs)) {
          const spot = spotOf([{ ...l, runs: read }], offsetOf([l], { line: 0, at: here.at }))
          this.set(i, l); this.swap(i, { ...l, runs: read }, spot.at)
          // What's typed behind a finished **word** is plain again.
          if (read.map(r => r.t).join('') !== text) this.next = { at: { line: i, at: spot.at }, style: {} }
        } else { this.set(i, l); if (!text && !this.els[i].querySelector('br')) this.els[i].replaceChildren(document.createElement('br')); this.last = [here, here]; this.count(); this.tell() }
      }
    }
    const is = this.text()
    if (is.length > MAX_NOTE && is.length > was.length) { this.draw(parse(was)); this.place(spotOf(this.lines, at)); return this.onFull() }
    if (is !== was) { this.note(was, is, at, true); this.onText(is) }
  }
  private set(i: number, l: Line) { this.lines = this.lines.map((x, k) => (k === i ? l : x)) }
  private swap(i: number, l: Line, at: number) { const el = this.build(l); this.els[i].replaceWith(el); this.els = this.els.map((e, k) => (k === i ? el : e)); this.set(i, l); this.count(); this.place({ line: i, at }) }
  private runs(from: Node): Run[] {
    const out: Run[] = []
    const walk = (n: Node, on: Omit<Run, 't'>) => {
      if (n.nodeType === 3) { const t = n.nodeValue!.replace(/\u00a0/g, ' ').replace(/[\n\u200b]/g, ''); if (t) out.push({ ...on, t }); return }
      if (!(n instanceof HTMLElement)) return
      const tag = n.tagName, more = { ...on, ...(/^(B|STRONG)$/.test(tag) && { b: true }), ...(/^(I|EM)$/.test(tag) && { i: true }), ...(/^(S|STRIKE|DEL)$/.test(tag) && { s: true }), ...(tag === 'CODE' && { c: true }), ...(tag === 'A' && !('auto' in n.dataset) && { href: (n as HTMLAnchorElement).getAttribute('href') ?? undefined }) }
      n.childNodes.forEach(c => walk(c, more))
    }
    walk(from, {})
    return tidy(out)
  }

  private beforeInput(e: InputEvent) {
    if (this.composing) return
    const [a, b] = this.range(), some = a.line !== b.line || a.at !== b.at, l = this.lines[a.line], type = e.inputType, mine = (run: () => void) => { e.preventDefault(); this.last = [a, b]; run() }
    if (type === 'insertParagraph' || type === 'insertLineBreak') return mine(() => { const r = some && !solid(l.k) ? remove(this.lines, a, b) : { lines: this.lines, caret: a }; this.apply(split(r.lines, r.caret)) })
    if (/^history/.test(type)) return mine(() => (type === 'historyUndo' ? this.undo() : this.redo()))
    if (/^format/.test(type)) { const m = ({ formatBold: 'b', formatItalic: 'i', formatStrikeThrough: 's' } as Record<string, Mark>)[type]; return mine(() => { if (m) this.mark(m) }) }
    if (/^delete/.test(type)) {
      if (some || solid(l.k)) return mine(() => this.apply(remove(this.lines, a, b)))
      if (/Backward$/.test(type) && !a.at) return mine(() => this.apply(backspace(this.lines, a.line)))
      const down = this.lines[a.line + 1]
      if (/Forward$/.test(type) && a.at === plain(l).length) return mine(() => { if (down) this.apply(solid(down.k) ? { lines: this.lines.filter(x => x !== down), caret: a } : remove(this.lines, a, { line: a.line + 1, at: 0 })) })
      return
    }
    if (type === 'insertFromPaste' || type === 'insertFromDrop' || type === 'insertFromYank') return e.preventDefault()
    if (type !== 'insertText' || !e.data) return
    const near = cut(l.runs, a.at - 1, a.at)[0], behind = cut(l.runs, a.at, a.at + 1)[0], leaving = !!near && ((near.href && near.href !== near.t && behind?.href !== near.href && !l.runs.some(r => r.href === r.t && r.href === near.href)) || (near.c && !behind?.c && e.data === ' '))
    if (!some && !solid(l.k) && !this.next && !leaving) return
    mine(() => {
      const r = solid(l.k) ? split(this.lines, a) : remove(this.lines, a, b), at = r.caret, on = r.lines[at.line], style = this.next?.style ?? (leaving ? {} : cut(this.lines[a.line].runs, a.at, a.at + 1)[0] ?? near ?? {}), { t: _, ...look } = style as Run
      this.next = null
      this.apply({ lines: r.lines.map((x, i) => (i === at.line ? { ...on, runs: tidy([...cut(on.runs, 0, at.at), { ...look, t: e.data! }, ...cut(on.runs, at.at)]) } : x)), caret: { line: at.line, at: at.at + e.data!.length } }, !some)
    })
  }
  private key(e: KeyboardEvent) {
    if (this.composing || e.isComposing) return
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), [a, b] = this.range(), l = this.lines[a.line], mine = (run: () => void) => { e.preventDefault(); e.stopPropagation(); this.last = [a, b]; run() }
    if (mod && !e.altKey) {
      if (k === 'z') return mine(() => (e.shiftKey ? this.redo() : this.undo()))
      if (k === 'y') return mine(() => this.redo())
      if (k === 'b' || k === 'i' || k === 'e') return mine(() => this.mark(k === 'e' ? 'c' : k as Mark))
      if (k === 'x' && e.shiftKey) return mine(() => this.mark('s'))
      if (k === 'enter' && l.k === 'todo') return mine(() => this.tick(a.line))
      if (k === 'a') return mine(() => this.place({ line: 0, at: 0 }, { line: this.lines.length - 1, at: plain(this.lines.at(-1)!).length }))
    }
    if (e.key === 'Tab' && !mod && this.lines.slice(a.line, b.line + 1).some(x => listy(x.k))) return mine(() => this.apply({ lines: indent(this.lines, a.line, b.line, e.shiftKey ? -1 : 1), caret: a, to: b }))
    if (e.altKey && !mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return mine(() => {
      const by = e.key === 'ArrowUp' ? -1 : 1, list = [...this.lines], [swap] = list.splice(by < 0 ? a.line - 1 : b.line + 1, by < 0 && !a.line ? 0 : 1)
      if (!swap) return
      list.splice(by < 0 ? b.line : a.line, 0, swap)
      this.apply({ lines: list, caret: { ...a, line: a.line + by }, to: { ...b, line: b.line + by } })
    })
    // Browsers don't always report these for a picture.
    if (solid(l.k) && a.line === b.line) {
      if (e.key === 'Backspace' || e.key === 'Delete') return mine(() => this.apply(remove(this.lines, a, b)))
      if (e.key === 'Enter') return mine(() => this.apply(split(this.lines, a)))
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { if (a.line === this.lines.length - 1) return mine(() => this.apply(split(this.lines, a))); return mine(() => this.place({ line: a.line + 1, at: 0 })) }
      if ((e.key === 'ArrowUp' || e.key === 'ArrowLeft') && a.line) return mine(() => this.place({ line: a.line - 1, at: Infinity }))
    }
  }
  private copy(e: ClipboardEvent) {
    const [a, b] = this.range()
    if (a.line === b.line && a.at === b.at && !solid(this.lines[a.line].k)) return false
    const list = this.lines.slice(a.line, b.line + 1).map((l, i, all) => (solid(l.k) ? l : { ...l, runs: cut(l.runs, i ? 0 : a.at, i === all.length - 1 ? b.at : Infinity) }))
    // A few words out of a line are only those words.
    e.clipboardData!.setData('text/plain', list.length === 1 && !solid(list[0].k) ? writeRuns(list[0].runs).md : write(list))
    e.preventDefault()
    return true
  }
  onPaste: (e: ClipboardEvent) => boolean = () => false
  private paste(e: ClipboardEvent) {
    this.last = this.range()
    if (this.onPaste(e)) return e.preventDefault()
    const text = e.clipboardData?.getData('text/plain')
    e.preventDefault()
    if (!text) return
    const [a, b] = this.last
    if (a.line === b.line && a.at !== b.at && /^https?:\/\/\S+$/.test(text.trim())) return this.link(text.trim())
    this.write(text)
  }
  private press(e: MouseEvent) {
    const el = (e.target as Element).closest?.<HTMLElement>('.ln'), i = el ? this.els.indexOf(el) : -1
    if (i < 0 || e.button) return
    const r = el!.getBoundingClientRect(), x = (e.clientX - r.left) / (r.width / el!.offsetWidth || 1)
    if (this.lines[i].k === 'todo' && x < parseFloat(getComputedStyle(el!).paddingLeft) - 2) { e.preventDefault(); this.tick(i) }
  }

  /* ---------- For the bar below ---------- */

  tick(i: number) {
    const here = this.focused(), was = this.text(), at = this.last
    this.draw(this.lines.map((l, k) => (k === i ? { ...l, done: !l.done } : l)))
    this.note(was, this.text(), offsetOf(this.lines, at[0]), false); this.onText(this.text())
    if (here) this.place(...at)
  }
  mark(m: Mark) {
    const [a, b] = this.last, s = this.style()
    if (s.some) return this.apply({ lines: restyle(this.lines, a, b, { [m]: s[m] ? undefined : true }), caret: a, to: b })
    if (!this.focused()) this.place(a)
    this.next = { at: this.last[0], style: { b: s.b || undefined, i: s.i || undefined, s: s.s || undefined, c: s.c || undefined, [m]: s[m] ? undefined : true } }
    this.onStyle(this.style())
  }
  become(k: Kind) { const [a, b] = this.last; this.apply({ lines: become(this.lines, a.line, b.line, k), caret: a, to: b }) }
  /** Puts text in, where the caret is or was. */
  write(text: string) { const [a, b] = this.last, r = a.line === b.line && a.at === b.at ? { lines: this.lines, caret: a } : remove(this.lines, a, b); this.apply(insert(r.lines, r.caret, text)) }
  link(href: string | undefined) {
    let [a, b] = this.last
    const l = this.lines[a.line]
    if (a.line === b.line && a.at === b.at) {
      // On a link, all of it is meant.
      let pos = 0
      const r = l.runs.find(r => { pos += r.t.length; return r.href && pos >= a.at && pos - r.t.length <= a.at })
      if (!r) { if (href) this.write(href); return }
      a = { line: a.line, at: pos - r.t.length }; b = { line: a.line, at: pos }
      if (r.t === r.href) { if (href) { this.last = [a, b]; this.write(href) } return }
    }
    this.apply({ lines: restyle(this.lines, a, b, { href }), caret: b })
  }
  resize(id: string, size: Line['size']) { this.apply({ lines: this.lines.map(l => (l.pic === id ? { ...l, size } : l)), caret: this.last[0] }) }
  drop(id: string) { const i = this.lines.findIndex(l => l.pic === id); if (i >= 0) this.apply(remove(this.lines, { line: i, at: 0 }, { line: i, at: 0 })) }
  /** Remembers the place someone is pointing at, for what's dropped there. */
  aim(y: number) { const i = this.els.findIndex(e => { const r = e.getBoundingClientRect(); return y < r.top + r.height / 2 }), line = i < 0 ? this.lines.length - 1 : Math.max(0, i - 1), s = { line, at: i === 0 ? 0 : plain(this.lines[line]).length }; this.last = [s, s] }
  end() { const s = { line: this.lines.length - 1, at: plain(this.lines.at(-1)!).length }; this.last = [s, s] }
  get here() { return this.last }
}
