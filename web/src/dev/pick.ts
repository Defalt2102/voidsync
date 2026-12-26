/** Names elements by what they are in the CSS, so a change finds them again, in this page and in the source. */
import { EVERYWHERE, type Sample } from '../../../shared/suite.ts'
import { find } from './apply.ts'

/** Comes and goes with what an element is doing right now. */
const PASSING = /^(on|off|open|over|shut|active|new|now|current|shown|hidden|lifted|waits|landing|leaving|busy|picked|veil|playing|first|last|newborn|dragging|resizing|pinned|ready|empty|mine|fresh|unread|warn|away|dnd|is-.*|has-.*|at-.*)$/
/** Used everywhere, so by itself it says nothing about where something is. */
const COMMON = new RegExp(`^(${EVERYWHERE})$`)
const classes = (el: Element) => [...el.classList].filter(c => !PASSING.test(c) && !c.startsWith('ds-') && /^[a-zA-Z][\w-]*$/.test(c))
const own = (el: Element) => { const c = classes(el); return c.length ? `${/^(button|input|a|h\d|p|small|b)$/i.test(el.tagName) && c.every(x => COMMON.test(x)) ? el.tagName.toLowerCase() : ''}.${c.join('.')}` : el.tagName.toLowerCase() }
const telling = (el: Element) => classes(el).some(c => !COMMON.test(c))

/** Everything that looks the same at the same kind of place. */
export function kind(el: Element): string {
  // A name like `app-you` says enough. `add` needs to be said with where it is.
  let at = own(el), found = classes(el).some(c => !COMMON.test(c) && c.includes('-'))
  for (let p = el.parentElement, n = 0; p && !found && n < 12; p = p.parentElement, n++) if (p.id !== 'root' && p !== document.body && classes(p).length) { if (telling(p)) { at = `${own(p)} ${at}`; found = true } }
  return at
}
/** Just this one, by its label if it has one, otherwise by its place. */
export function one(el: Element): string {
  const all = kind(el), same = (at: string) => { const f = find(at); return f.length === 1 && f[0] === el }
  if (same(all)) return all
  const typed = inBlock(el)
  if (typed && same(typed)) return typed
  const label = el.getAttribute('aria-label')
  if (label && label.length < 40 && /^[\p{L}\p{N} ,.()+’'-]+$/u.test(label) && same(`${all}[aria-label="${label}"]`)) return `${all}[aria-label="${label}"]`
  let path = ''
  for (let x: Element | null = el, n = 0; x && n < 14; x = x.parentElement, n++) {
    const kids = x.parentElement ? [...x.parentElement.children] : [x], step = `${own(x)}${kids.length > 1 ? `:nth-child(${kids.indexOf(x) + 1})` : ''}`
    path = path ? `${step} > ${path}` : step
    if (!same(path)) continue
    // Said with where it is, so it doesn't fit something else on another day.
    for (let p: Element | null = x; p; p = p.parentElement) if (telling(p)) return p === x ? path : `${own(p)} ${path}`
    return path
  }
  return path
}
/** The same, only in blocks of this type. */
export function inBlock(el: Element): string | null {
  const block = el.closest('.block'), type = block && [...block.classList].find(c => /^block-[a-z]+$/.test(c))
  return type && block !== el ? `.${type} ${kind(el)}` : null
}
/** A few words about it for the file. Nothing people wrote or are called. */
export function sampleOf(el: HTMLElement): Sample {
  const wide = el.closest('.msg, .tweet, .notepad, .person, .avatar, .block-head h2, [data-seat], .app-rail .places, .app-dm'), own = el.matches('button, a, h1, h2, h3, h4, label, small, p, summary, [role=tab]') && !wide ? el.innerText.trim().replace(/\s+/g, ' ') : '', label = wide || el.matches('.block-head') ? '' : el.getAttribute('aria-label') ?? el.getAttribute('placeholder') ?? ''
  return { tag: `${el.tagName.toLowerCase()}${classes(el).map(c => `.${c}`).join('')}`.slice(0, 160), ...(own && own.length <= 80 && { text: own }), ...(label && label.length <= 80 && { label }) }
}
/** Its text, if there's just one piece of it. */
export function wordsOf(el: Element) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), found: string[] = []
  while (walk.nextNode() && found.length < 2) { const t = (walk.currentNode as Text).data.trim(); if (t) found.push(t) }
  return found.length === 1 && !el.closest('.msg p, .tweet, .notepad, .prose') ? found[0] : null
}
