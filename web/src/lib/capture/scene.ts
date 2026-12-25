/**
 * The dark screen for writing down a thought, and the black hole that takes it. Without React and without imports,
 * as the Windows program shows the same one over everything (desktop/ copies this file and scene.css).
 */
export interface Wants {
  /** Sends it. If that fails, the text comes back. */
  send: (text: string) => Promise<unknown>
  /** Where on the screen it lands, if that's in view. */
  target?: () => { x: number; y: number } | null
  /** The hole has let go of it. */
  landed?: () => void
  closed?: () => void
  calm?: boolean
}
export const MAX_CAPTURE = 4000
/** What was typed when someone pressed Escape, for the next time. */
let kept = ''
let open: HTMLDialogElement | null = null
export const isWriting = () => !!open

const HTML = `<div class="capture-dark"></div>
<div class="capture-hole"><span class="void" aria-hidden="true"><i class="void-glow"></i><i class="void-disk"></i><i class="void-halo"></i><i class="void-core"></i><i class="void-disk front"></i></span></div>
<div class="capture-box"><i class="capture-frame"></i><textarea rows="1" maxlength="${MAX_CAPTURE}" placeholder="What’s on your mind?" aria-label="Your note" enterkeyhint="send"></textarea><p class="capture-text" aria-hidden="true"></p></div>
<p class="capture-help"><span><kbd>Enter</kbd> sends it</span><span><kbd>Shift</kbd> <kbd>Enter</kbd> new line</span><span><kbd>Esc</kbd> closes</span></p>
<p class="capture-error" role="alert"></p>`

const over = (a: Animation) => a.finished.catch(() => {})
/** One letter's way into the hole: around it, faster and smaller the closer it gets. */
function fall(el: HTMLElement, hole: { x: number; y: number }, wait: number) {
  const r = el.getBoundingClientRect(), x = r.x + r.width / 2 - hole.x, y = r.y + r.height / 2 - hole.y, far = Math.hypot(x, y), from = Math.atan2(y, x), N = 14
  const frames = Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N, d = far * (1 - t ** 2.2), a = from + 2.4 * t ** 1.8
    return { transform: `translate(${Math.cos(a) * d - x}px, ${Math.sin(a) * d - y}px) rotate(${t * t * 200}deg) scale(${1 - t ** 3 * .92})`, opacity: t < .9 ? 1 : 1 - (t - .9) * 10 }
  })
  return over(el.animate(frames, { duration: 520 + Math.min(far, 700) * .35, delay: wait, easing: 'linear', fill: 'both' }))
}
/** Letters for something short, otherwise words or bigger pieces, so there are never more than a few hundred to move. */
function pieces(text: string) {
  const bits = text.length <= 220 ? [...text] : text.split(/(\s+)/), size = Math.ceil(bits.length / 260)
  return Array.from({ length: Math.ceil(bits.length / size) }, (_, i) => bits.slice(i * size, (i + 1) * size).join(''))
}

/** Opens it. While it's open already, that one is used. */
export function write(o: Wants) {
  if (open) { open.querySelector('textarea')!.focus(); return }
  const d = open = document.createElement('dialog'), find = <T extends HTMLElement>(q: string) => d.querySelector<T>(q)!
  d.className = 'capture'
  d.setAttribute('aria-label', 'Write a note')
  d.innerHTML = HTML
  document.body.append(d)
  const field = find<HTMLTextAreaElement>('textarea'), box = find('.capture-box'), hole = find('.capture-hole'), text = find('.capture-text'), error = find('.capture-error')
  let busy = false, gone = false
  const grow = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight}px` }
  function close() {
    if (gone) return
    gone = true; open = null
    d.classList.add('leaving')
    setTimeout(() => { d.close(); d.remove(); o.closed?.() }, o.calm ? 0 : 200)
  }
  async function go() {
    const said = field.value.trim()
    if (busy || !said) return
    busy = true; kept = said; error.textContent = ''
    const sent = o.send(said).then(() => true, (e: unknown) => { error.textContent = e instanceof Error ? e.message : 'That didn’t work. Try again.'; return false })
    if (!o.calm) {
      text.replaceChildren(...pieces(field.value).map(t => Object.assign(document.createElement('span'), { textContent: t })))
      text.scrollTop = field.scrollTop
      d.classList.add('taking')
      await over(hole.animate([{ scale: 0, rotate: '-120deg' }, { scale: 1.12, offset: .7 }, { scale: 1, rotate: '0deg' }], { duration: 340, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'both' }))
      const r = hole.getBoundingClientRect(), at = { x: r.x + r.width / 2, y: r.y + r.height / 2 }, b = box.getBoundingClientRect(), all = [...text.children] as HTMLElement[]
      const near = all.map(el => { const c = el.getBoundingClientRect(); return Math.hypot(c.x + c.width / 2 - at.x, c.y + c.height / 2 - at.y) }), least = Math.min(...near), most = Math.max(...near)
      const up = at.y - b.y - b.height / 2
      await Promise.all([
        ...all.map((el, i) => fall(el, at, most > least ? (near[i] - least) / (most - least) * 260 : 0)),
        over(find('.capture-frame').animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${up * .35}px) perspective(500px) rotateX(38deg) scale(.6, 1.1)`, opacity: .8, offset: .6 }, { transform: `translateY(${up}px) perspective(500px) rotateX(70deg) scale(.02, .1)`, opacity: 0 }], { duration: 620, delay: 200, easing: 'cubic-bezier(.6, 0, .9, .4)', fill: 'both' })),
      ])
    }
    if (!await sent) {
      for (const a of d.getAnimations({ subtree: true })) if (!(a instanceof CSSAnimation) && !(a instanceof CSSTransition)) a.cancel()
      d.classList.remove('taking'); busy = false; field.focus()
      return
    }
    kept = ''
    if (!o.calm) {
      const to = o.target?.() ?? null, r = hole.getBoundingClientRect()
      d.classList.add('landing')
      await over(hole.animate(to
        ? [{ transform: 'none' }, { transform: `translate(${to.x - r.x - r.width / 2}px, ${to.y - r.y - r.height / 2}px) scale(.34)` }]
        : [{ transform: 'none' }, { transform: 'scale(1.18)', offset: .3 }, { transform: 'scale(0) rotate(160deg)' }], { duration: to ? 460 : 320, easing: to ? 'cubic-bezier(.5, 0, .2, 1)' : 'ease-in', fill: 'both' }))
      o.landed?.()
      if (to) await over(hole.animate([{ scale: 1 }, { scale: 1.5, offset: .35 }, { scale: 0 }], { duration: 260, easing: 'ease-in', fill: 'both' }))
    } else o.landed?.()
    close()
  }
  d.addEventListener('cancel', e => { e.preventDefault(); if (!busy) { kept = field.value; close() } })
  d.addEventListener('pointerdown', e => { if (!busy && !(e.target as Element).closest('.capture-box')) { e.preventDefault(); kept = field.value; close() } })
  d.addEventListener('keydown', e => {
    e.stopPropagation()
    if (e.key === 'Tab') e.preventDefault()
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void go() }
  })
  field.addEventListener('input', () => { grow(); error.textContent = '' })
  field.value = kept
  d.showModal()
  field.focus(); field.select(); grow()
}
