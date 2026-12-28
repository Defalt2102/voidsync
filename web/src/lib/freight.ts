/** Pictures that ride along the conveyor belts: whatever the block a belt starts at shows right now. Drawn straight into the page, a few at a time. */
import { knob } from './knobs.ts'
import { calm, nodeOf } from './motions.ts'
import { useRest } from './rest.ts'

const EVERY = 700, MOST = 7
/** Not what's explicit or covered, and nothing small such as faces and icons. */
const HIDDEN = '[data-explicit], .veil, .veiled, .covered, .avatar, .haze, .block-head, .block-settings'
function picturesOf(id: string) {
  const out = new Set<string>()
  for (const i of nodeOf(id)?.querySelectorAll('img') ?? []) if (i.complete && i.naturalWidth >= 40 && i.clientWidth >= 48 && i.clientHeight >= 48 && !i.closest(HIDDEN)) out.add(i.currentSrc || i.src)
  return [...out]
}
export function loadBelts(box: HTMLElement) {
  const last = new WeakMap<Element, { at: number; src: string }>()
  const tick = () => {
    if (document.hidden || useRest.getState().on) return
    for (const g of box.querySelectorAll('.arrow.belt[data-arrow]')) {
      const r = g.querySelector('.line')?.getBoundingClientRect()
      g.toggleAttribute('data-far', !!r && (r.right < -40 || r.bottom < -40 || r.left > innerWidth + 40 || r.top > innerHeight + 40))
    }
    const still = calm()
    for (const lane of box.querySelectorAll<HTMLElement>('[data-freight]')) {
      const path = box.querySelector<SVGPathElement>(`g[data-arrow="${lane.dataset.freight}"] > .line`), long = path?.getAttribute('d') ? path.getTotalLength() : 0
      const r = path?.getBoundingClientRect(), seen = !!r && r.right > -80 && r.bottom > -80 && r.left < innerWidth + 80 && r.top < innerHeight + 80
      if (still || !long || !seen) { if (still) lane.replaceChildren(); continue }
      // As fast as the belt below them, see `Belt` in components/Arrows.tsx.
      const wide = Number(lane.dataset.width), speed = wide * knob('belt-speed'), size = wide * 1.4, apart = Math.max(size * 2.1, long / MOST), time = (long / speed) * 1000, was = last.get(lane), now = Date.now()
      if (was && now - was.at < (apart / speed) * 1000) continue
      const all = picturesOf(lane.dataset.from!)
      if (!all.length) continue
      const put = (ahead: number) => {
        const others = all.filter(s => s !== last.get(lane)?.src), from = others.length ? others : all, src = from[Math.floor(Math.random() * from.length)], img = new Image()
        img.alt = ''; img.referrerPolicy = 'no-referrer'; img.decoding = 'async'; img.draggable = false
        img.style.width = img.style.height = `${size}px`
        img.onerror = () => img.remove()
        img.src = src; lane.append(img)
        const go = img.animate({ offsetDistance: lane.dataset.back ? ['100%', '0%'] : ['0%', '100%'] }, { duration: time })
        go.currentTime = ahead * time
        go.onfinish = () => img.remove()
        last.set(lane, { at: now, src })
      }
      // The first time, the belt is already full.
      if (!was) for (let d = long - apart; d > 0; d -= apart) put(d / long)
      put(0)
    }
  }
  tick()
  const t = setInterval(tick, EVERY)
  // They stop where they are, and go on from there.
  let since = 0
  const stop = useRest.subscribe(({ on }) => {
    for (const a of box.querySelectorAll('[data-freight] img')) for (const go of a.getAnimations()) if (on) go.pause(); else go.play()
    if (on) since = Date.now()
    else { for (const lane of box.querySelectorAll('[data-freight]')) { const was = last.get(lane); if (was) was.at += Date.now() - since } tick() }
  })
  return () => { clearInterval(t); stop(); for (const lane of box.querySelectorAll('[data-freight]')) lane.replaceChildren() }
}
