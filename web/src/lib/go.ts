/** Where a notification, a line under the bell or a shortcut of the app leads: `chat:5`, `desk:2` (a shared board), `streams:7` (what someone streams), `room:ABCD-EFGH` (into a watchroom, by its code), `focus`, `friends`, `chats`, `bell`, `block:watchlist`, `watch:<url>`. */
import { addBlock, allBoards, flyTo, playVideo, seek, showChat, switchBoard, useBoard } from '../state/board.ts'
import { deskId } from '../state/desks.ts'
import { blockOf, joinRoom, openRoom } from '../state/rooms.ts'
import { useStreams } from '../state/streams.ts'
import { toast, useUI } from '../state/ui.ts'
import { useCompanion } from './companion.ts'
import { errorText } from './api.ts'
import { asked } from './widget.ts'
import { worker } from './worker.ts'

export function go(to: string) {
  const [, kind, what = ''] = to.match(/^(\w+)(?::(.*))?$/s) ?? []
  useUI.setState({ panel: kind === 'bell' ? 'bell' : null, search: false })
  if (kind === 'chat') showChat(Number(what))
  if (kind === 'chats') showChat()
  if (kind === 'friends') { useUI.setState({ friends: true }); showChat() }
  if (kind === 'desk') switchBoard(`desk:${what}`)
  if (kind === 'streams') {
    useStreams.setState({ wanted: Number(what) || null })
    const b = seek(x => x.type === 'stream')
    if (b) setTimeout(() => flyTo(b), 60)
    // On a shared board it would be everyone's.
    else { if (deskId(useBoard.getState().board)) switchBoard(allBoards()[0].id); if (addBlock('stream')) toast('User Streams is on your board now, to watch it there.') }
  }
  if (kind === 'focus') {
    const b = seek(x => x.type === 'focus')
    if (b) setTimeout(() => flyTo(b), 60)
    // On a shared board it would be everyone's.
    else { if (deskId(useBoard.getState().board)) switchBoard(allBoards()[0].id); if (addBlock('focus')) toast('Focus is on your board now.') }
  }
  if (kind === 'room') void joinRoom(what).then(id => {
    // On a shared board a new block would be everyone's.
    if (!blockOf(id) && deskId(useBoard.getState().board)) switchBoard(allBoards()[0].id)
    openRoom(id)
  }).catch(e => toast(errorText(e)))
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

useCompanion.subscribe((s, p) => { if (s.go && s.go !== p.go) go(s.go.to) })

void worker()
navigator.serviceWorker?.addEventListener('message', e => { if (typeof e.data?.go === 'string') go(e.data.go) })
