/** What rules and added buttons do. The list with their names: DEEDS in shared/suite.ts. */
import type { BlockType } from '../../../shared/types.ts'
import type { Deed } from '../../../shared/suite.ts'
import { meta } from '../blocks/meta.ts'
import { showProfile } from '../components/FullProfile.tsx'
import { go } from '../lib/go.ts'
import { inApp, open, setView } from '../state/app.ts'
import { addBlock, fit, flyTo, offered, tidy, useBoard } from '../state/board.ts'
import { capture } from '../state/captures.ts'
import { undoLast } from '../state/history.ts'
import { toggleTheme, useSession } from '../state/session.ts'
import { openProfile, toast, useUI, type Section } from '../state/ui.ts'
import { flip } from './apply.ts'

export function run(d: Deed, by?: Element) {
  const type = d.with as BlockType, add = () => { if (offered().includes(type)) { const id = addBlock(type); if (id && inApp()) open({ kind: 'block', id }) } else toast(`“${meta[type]?.name ?? type}” can’t be added here.`) }
  const jobs: Record<string, () => unknown> = {
    add, open: () => { const b = Object.values(useBoard.getState().blocks).find(b => b.type === type); if (!b) add(); else if (inApp()) open({ kind: 'block', id: b.id }); else flyTo(b) },
    menu: () => useUI.setState({ voidOpen: true, spot: null }), search: () => useUI.setState({ search: true }), capture, bell: () => useUI.setState({ panel: 'bell', section: null }), follows: () => useUI.setState({ panel: 'follows', section: null }),
    friends: () => go('friends'), settings: () => openProfile(d.with as Section), profile: () => showProfile(useSession.getState().me!), mode: () => setView(inApp() ? 'canvas' : 'app'),
    theme: () => toggleTheme((by ?? document.body).getBoundingClientRect()), tidy, fit, undo: () => undoLast()(), templates: () => useUI.setState({ templates: true }), source: () => useUI.setState({ source: true }),
    say: () => toast(d.with!), flip: () => flip(d.with!) }
  void jobs[d.id]?.()
}
