/** Where a notification, a line under the bell or a shortcut of the app leads: `chat:5`, `desk:2`, `stream:2` (a shared board's stream), `friends`, `chats`, `bell`, `block:watchlist`, `watch:<url>`. */
import { flyTo, playVideo, seek, showChat, showDeskChat, switchBoard, useBoard } from '../state/board.ts'
import { useUI } from '../state/ui.ts'
import { asked } from './widget.ts'
import { worker } from './worker.ts'

export function go(to: string) {
  const [, kind, what = ''] = to.match(/^(\w+)(?::(.*))?$/s) ?? []
  useUI.setState({ panel: kind === 'bell' ? 'bell' : null, search: false })
  if (kind === 'chat') showChat(Number(what))
  if (kind === 'chats') showChat()
  if (kind === 'friends') { useUI.setState({ friends: true }); showChat() }
  if (kind === 'desk') showDeskChat(Number(what))
  if (kind === 'stream') { switchBoard(`desk:${Number(what)}`); const b = Object.values(useBoard.getState().blocks).find(x => x.type === 'stream'); if (b) setTimeout(() => flyTo(b), 60) }
  if (kind === 'board') switchBoard(what)
  if (kind === 'watch') playVideo(what)
  if (kind === 'block') { const b = seek(x => x.type === what); if (b) setTimeout(() => flyTo(b), 60) }
}
/** Takes something out of the address, so that reloading doesn't bring it back. */
export function taken(name: string): string | null {
  const u = new URL(location.href), v = u.searchParams.get(name)
  if (v === null) return null
  u.searchParams.delete(name)
  history.replaceState(null, '', u)
  return v
}
asked.go = to => { window.focus(); go(to) }
const first = taken('go')
if (first) { if (useBoard.getState().loaded) go(first); else { const stop = useBoard.subscribe(s => { if (s.loaded) { stop(); setTimeout(() => go(first), 400) } }) } }

void worker()
navigator.serviceWorker?.addEventListener('message', e => { if (typeof e.data?.go === 'string') go(e.data.go) })
