/** A post dragged out of X's own page. The companion says where the pointer is, and chats get it as an ordinary drop. */
import { postIn } from './posts.ts'
import '../blocks/chat.css'

interface Step { step: string; url: string; x: number; y: number }
let tag: HTMLElement | null = null, over: Element | null = null

/** Resolves to whether the chat takes it. */
function pass(type: string, to: Element, url: string) {
  const data = new DataTransfer()
  data.setData('text/uri-list', url)
  return !to.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
}
export function stopCarrying() {
  if (over) pass('dragleave', over, '')
  tag?.remove()
  tag = over = null
}
export function carryPost(frame: HTMLIFrameElement, { step, url, x, y }: Step) {
  const post = postIn(url)
  if (!post || step === 'cancel') return stopCarrying()
  // The canvas may be zoomed.
  const r = frame.getBoundingClientRect(), s = r.width / frame.offsetWidth, at = { x: r.x + Number(x) * s, y: r.y + Number(y) * s }
  const chat = document.elementFromPoint(at.x, at.y)?.closest('.thread') ?? null
  if (step === 'drop') {
    // Leaving first would take back what the drop shows.
    if (chat && pass('dragover', chat, post.url)) { pass('drop', chat, post.url); over = null }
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
  tag.classList.toggle('ready', !!chat && pass('dragover', chat, post.url))
  tag.style.transform = `translate(${at.x + 14}px,${at.y + 12}px)`
}
