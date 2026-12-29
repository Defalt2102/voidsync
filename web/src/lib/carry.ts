/** Things carried without the browser's own dragging: posts out of X's page, pictures out of a gallery's free layout. Chats and galleries get them as an ordinary drop. */
import { postIn } from './posts.ts'
import { letBe, pointAt } from './spring.ts'
import { toast } from '../state/ui.ts'
import '../blocks/chat.css'

interface Step { step: string; url: string; x: number; y: number }
type Fill = (d: DataTransfer) => void
let tag: HTMLElement | null = null, over: Element | null = null, row: Element | null = null

/** Resolves to whether it's taken there. */
function pass(type: string, to: Element, fill?: Fill, at = { x: 0, y: 0 }) {
  const data = new DataTransfer()
  fill?.(data)
  return !to.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: at.x, clientY: at.y }))
}
export function stopCarrying() {
  if (over) pass('dragleave', over)
  letBe()
  tag?.remove(); delete document.documentElement.dataset.carrying
  row?.classList.remove('taking')
  tag = over = row = null
}
/** Dropped on a chat in the list: that chat opens and takes it. */
export function dropInto(row: Element, fill: Fill) {
  const block = row.closest('.block-chat')!, before = block.querySelector('.thread'), same = !!row.querySelector('.person.on'), until = Date.now() + 2000
  row.querySelector<HTMLElement>('.person')!.click()
  const look = () => {
    const thread = block.querySelector('.thread')
    if (thread && (same || thread !== before)) { if (pass('dragover', thread, fill)) pass('drop', thread, fill) }
    else if (Date.now() < until) requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
function put(label: () => Node | string) {
  if (tag) return
  tag = document.createElement('div')
  tag.className = 'carried'; tag.popover = 'manual'
  tag.append(label())
  document.body.append(tag); document.documentElement.dataset.carrying = ''
  // Also above pinned chats.
  tag.showPopover()
}
const mark = (to: Element | null) => { if (row !== to) { row?.classList.remove('taking'); to?.classList.add('taking'); row = to } }
const go = (at: { x: number; y: number }) => { tag!.style.transform = `translate(${at.x + 14}px,${at.y + 12}px)` }
/** What's at the pointer while the browser itself does the dragging. `listed` is a chat in the list that would take it. */
export function showTag(at: { x: number; y: number }, label: () => Node | string, listed: Element | null) { put(label); mark(listed); tag!.classList.toggle('ready', !!listed); go(at) }
/** `takers` is what may get it, besides the chats in the list. `label` makes what's shown at the pointer. */
export function carryOver(at: { x: number; y: number }, takers: string, fill: Fill, label: () => Node | string) {
  const under = document.elementFromPoint(at.x, at.y), to = under?.closest(takers) ?? null, listed = under?.closest('.chat-row') ?? null
  pointAt(under, true)
  put(label)
  if (over && over !== to) pass('dragleave', over)
  over = to
  mark(listed)
  tag!.classList.toggle('ready', !!listed || !!to && pass('dragover', to, fill, at))
  go(at)
}
export function carryDrop(at: { x: number; y: number }, takers: string, fill: Fill) {
  const under = document.elementFromPoint(at.x, at.y), to = under?.closest(takers) ?? null, listed = under?.closest('.chat-row') ?? null
  // Leaving first would take back what the drop shows.
  const taken = !!to && pass('dragover', to, fill, at)
  if (taken) { pass('drop', to!, fill, at); over = null } else if (listed) dropInto(listed, fill)
  stopCarrying()
  return taken || !!listed || (!to && under?.closest('.block-chat') ? 'chat' as const : false)
}
export function carryPost(frame: HTMLIFrameElement, { step, url, x, y }: Step) {
  if (step === 'lost') { stopCarrying(); return toast('VoidSync couldn’t tell which post that is. In X, use Share, then Copy link, and paste it into the chat.') }
  const post = postIn(url)
  if (!post || step === 'cancel') return stopCarrying()
  // The canvas may be zoomed.
  const r = frame.getBoundingClientRect(), s = r.width / frame.offsetWidth, at = { x: r.x + Number(x) * s, y: r.y + Number(y) * s }, fill: Fill = d => d.setData('text/uri-list', post.url)
  if (step !== 'drop') carryOver(at, '.thread', fill, () => (post.handle ? `Post by @${post.handle}` : 'Post on X'))
  else if (carryDrop(at, '.thread', fill) === 'chat') toast('Drop the post on a chat.')
}
