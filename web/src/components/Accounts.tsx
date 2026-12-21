/** Linked accounts in the profile panel. */
import { useState } from 'react'
import { api, errorText } from '../lib/api.ts'
import { useSession } from '../state/session.ts'
import { toast } from '../state/ui.ts'

export function Accounts() {
  const discord = useSession(s => s.me!.discord), features = useSession(s => s.features)
  const [busy, setBusy] = useState(false)
  async function run(job: () => Promise<unknown>) { setBusy(true); try { await job() } catch (e) { toast(errorText(e)) } finally { setBusy(false) } }
  return (
    <section className="accounts">
      <h3>Linked accounts</h3>
      <div className="account"><span><b>Discord</b><small>{discord !== null ? `Linked as ${discord}` : features.discord
        ? 'Shows your Discord banner here, and suggests friends. Others who linked Discord will see your name in their suggestions too.' : 'Not set up on this server yet.'}</small></span>
        {discord !== null ? <button className="btn" disabled={busy} onClick={() => void run(() => api('DELETE', '/discord'))}>Unlink</button>
          : features.discord && <button className="btn primary" disabled={busy} onClick={() => void run(async () => { location.href = (await api<{ url: string }>('POST', '/discord/link')).url })}>Link</button>}
      </div>
    </section>
  )
}
