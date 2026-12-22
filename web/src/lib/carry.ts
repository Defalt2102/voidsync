/** A post dragged out of X's own page. The companion says where the pointer is, and chats get it as an ordinary drop. */
import { postIn } from './posts.ts'
import { toast } from '../state/ui.ts'
import '../blocks/chat.css'

interface Step { step: string; url: string; x: number; y: number }
let tag: HTMLElement | null = null, over: Element | null = null, row: Element | null = null

/** Resolves to whether the chat takes it. */
function pass(type: string, to: Element, url: string) {
  const data = new DataTransfer()
  data.setData('text/uri-list', url)
  return !to.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
}
export function stopCarrying() {
  if (over) pass('dragleave', over, '')
  tag?.remove()
  row?.classList.remove('taking')
  tag = over = row = null
}
/** Dropped on a chat in the list: that chat opens and takes it. */
function dropInto(row: Element, url: string) {
  const block = row.closest('.block-chat')!, before = block.querySelector('.thread'), same = !!row.querySelector('.person.on'), until = Date.now() + 2000
  row.querySelector<HTMLElement>('.person')!.click()
  const look = () => {
    const thread = block.querySelector('.thread')
    if (thread && (same || thread !== before)) { if (pass('dragover', thread, url)) pass('drop', thread, url) }
    else if (Date.now() < until) requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
export function carryPost(frame: HTMLIFrameElement, { step, url, x, y }: Step) {
  if (step === 'lost') { stopCarrying(); return toast('VoidSync couldn’t tell which post that is. In X, use Share, then Copy link, and paste it into the chat.') }
  const post = postIn(url)
  if (!post || step === 'cancel') return stopCarrying()
  // The canvas may be zoomed.
  const r = frame.getBoundingClientRect(), s = r.width / frame.offsetWidth, at = { x: r.x + Number(x) * s, y: r.y + Number(y) * s }
  const under = document.elementFromPoint(at.x, at.y), chat = under?.closest('.thread') ?? null, listed = under?.closest('.chat-row') ?? null
  if (step === 'drop') {
    // Leaving first would take back what the drop shows.
    if (chat && pass('dragover', chat, post.url)) { pass('drop', chat, post.url); over = null }
    else if (listed) dropInto(listed, post.url)
    else if (!chat && under?.closest('.block-chat')) toast('Drop the post on a chat.')
    return stopCarrying()
  }
  if (!tag) {
    tag = document.createElement('div')
    tag.className = 'carried'; tag.popover = 'manual'
    tag.textContent = post.handle ? `Post by @${post.handle}` : 'Post on X'
    document.body.append(tag)
    // Also above pinned chats.
    tag.showPopover()
  }
  if (over && over !== chat) pass('dragleave', over, '')
  over = chat
  if (row !== listed) { row?.classList.remove('taking'); listed?.classList.add('taking'); row = listed }
  tag.classList.toggle('ready', !!listed || !!chat && pass('dragover', chat, post.url))
  tag.style.transform = `translate(${at.x + 14}px,${at.y + 12}px)`
}
