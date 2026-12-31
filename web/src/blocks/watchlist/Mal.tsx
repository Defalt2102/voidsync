/** In the watchlist's settings: importing a list from MyAnimeList. */
import { Download } from 'lucide-react'
import { cancelMal, importMal, useMal } from '../../state/mal.ts'
import { useSession } from '../../state/session.ts'
import { useUI } from '../../state/ui.ts'

export function Mal() {
  const on = useSession(s => s.features.mal), admin = useSession(s => !!s.me?.admin), { step, said, bad } = useMal()
  return (
    <div className="field mal"><span className="label">MyAnimeList</span>
      {!on ? admin ? <><small>Set it up once in the admin panel, and everyone here can import their list.</small><button type="button" className="btn" onClick={() => useUI.setState({ panel: 'admin', section: null })}>Open the admin panel</button></>
        : <small>You could import your list from there, but whoever runs this VoidSync has to set it up first.</small>
        : step === 'no' ? <><button type="button" className="btn" onClick={() => void importMal()}><Download size={16} />Import from MyAnimeList</button>
          {said ? <small className={bad ? 'error' : ''} role="status">{said}</small> : <small>You sign in on MyAnimeList’s own page, in a small window. VoidSync reads your list once and doesn’t keep the sign-in. Shows you’re further in here stay as they are.</small>}</>
          : <MalBusy />}
    </div>
  )
}
/** While it's going on. */
export function MalBusy() {
  const { step, part } = useMal()
  return step === 'signing' ? <><small role="status">Sign in in the small window, and allow VoidSync to read your list.</small><button type="button" className="btn" onClick={cancelMal}>Cancel</button></>
    : <><small role="status">Looking up your shows. Long lists can take a few minutes. Leave this page open.</small><progress className="mal-bar" value={part} aria-label="Importing" /></>
}
