/** Choosing a profile picture, and going back to an earlier one. */
import { useEffect, useRef, useState } from 'react'
import { ImageUp, X } from 'lucide-react'
import { discordPicture, pictureWanted } from '../lib/discord.ts'
import { api, errorText, get } from '../lib/api.ts'
import { useSession } from '../state/session.ts'
import { toast } from '../state/ui.ts'
import { AvatarCrop } from './AvatarCrop.tsx'

export function ProfilePicture() {
  const me = useSession(s => s.me)!
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [past, setPast] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  // Every change to the account arrives as a new `me`, from other tabs too.
  useEffect(() => { let here = true; get<string[]>('/me/avatars').then(p => { if (here) setPast(p) }, () => {}); return () => { here = false } }, [me])
  async function run(method: string, path: string) { setBusy(true); try { await api(method, path) } catch (e) { toast(errorText(e)) } finally { setBusy(false) } }
  async function fromDiscord() { setBusy(true); try { setFile(await discordPicture()) } catch (e) { toast(errorText(e)) } finally { setBusy(false) } }
  // Asked for before leaving to link Discord.
  useEffect(() => { if (me.discord !== null && pictureWanted()) void fromDiscord() }, [])
  const idOf = (url: string) => url.split('/').at(-1)!
  return <>
    <div className="row picture">
      <button className="btn" disabled={busy} onClick={() => input.current!.click()}><ImageUp size={16} />{me.avatar ? 'Change picture' : 'Upload a picture'}</button>
      {me.discord !== null && <button className="btn" disabled={busy} onClick={() => void fromDiscord()}>Use Discord picture</button>}
      {me.avatar && <button className="btn ghost" disabled={busy} onClick={() => void run('DELETE', '/me/avatar')}>Remove picture</button>}
      <input ref={input} type="file" hidden accept="image/*" onChange={e => { setFile(e.target.files![0] ?? null); e.target.value = '' }} />
    </div>
    {past.length > 0 && <div className="field past">
      <span className="label">Earlier pictures</span>
      <ul>{past.map(url => (
        <li key={url}><button type="button" disabled={busy} title="Use this one again" aria-label="Use this picture again" onClick={() => void run('PUT', `/me/avatar/${idOf(url)}`)}><img src={url} alt="" draggable={false} /></button>
          <button type="button" className="drop" disabled={busy} title="Delete for good" aria-label="Delete this picture for good" onClick={() => void run('DELETE', `/me/avatars/${idOf(url)}`)}><X size={12} /></button></li>))}</ul>
      <small>Only you see these. The last 10 are kept.</small></div>}
    {file && <AvatarCrop file={file} onDone={() => setFile(null)} />}
  </>
}
