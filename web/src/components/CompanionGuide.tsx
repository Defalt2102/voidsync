/** Walks people through adding the companion. Opens by itself when a computer doesn't have it yet. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, Download, FileArchive, MousePointer2, Puzzle, X } from 'lucide-react'
import { errorText } from '../lib/api.ts'
import { useCompanion } from '../lib/companion.ts'
import { openWindow } from '../lib/inside.ts'
import { newer } from '../lib/notes.ts'
import { browser, downloadCompanion, FIREFOX_FILE, isPhone, type Browser } from '../lib/pack.ts'
import { copyText } from '../lib/save.ts'
import { sourcesChanged } from '../lib/feeds.ts'
import { useBoard } from '../state/board.ts'
import { useInLine } from '../state/queue.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import { signInToX, useX } from '../state/x.ts'
import { IconButton } from './ui.tsx'
import './companion-guide.css'

const LATER = 'voidsync-guide-later', DAY = 86_400_000
const snooze = (days: number) => { try { localStorage.setItem(LATER, String(Date.now() + days * DAY)) } catch { /* private mode */ } }
const snoozed = () => { try { return Number(localStorage.getItem(LATER)) > Date.now() } catch { return false } }
/** Older ones are asked to update. Raise it only when most people need what's new, and otherwise ask where it's missing, as the radio's search does. */
const ENOUGH = '1.8.0'
export const outdated = (version: string | null) => !!version && newer(ENOUGH, version)
export const updatable = (version: string | null) => !!version && newer(__COMPANION__, version)

export function CompanionGuide() {
  const open = useUI(s => s.guide), version = useCompanion(s => s.version), loaded = useBoard(s => s.loaded)
  const server = useSession(s => s.features.demo || s.features.serverFeeds)
  const dialog = useRef<HTMLDialogElement>(null), [due, setDue] = useState(false), shown = useInLine('companion', open || due, open)
  const needed = !server && loaded && (!version || outdated(version))
  useEffect(() => {
    if (!needed || isPhone() || snoozed()) return
    // An installed companion says hello well before this.
    const t = setTimeout(() => setDue(true), 1800)
    return () => clearTimeout(t)
  }, [needed])
  // Set up while this still waited for its turn.
  useEffect(() => { if (!needed && !shown) setDue(false) }, [needed, shown])
  useEffect(() => {
    const d = dialog.current!
    if (shown && !d.open) d.showModal()
    if (!shown && d.open) d.close()
  }, [shown])
  const close = (days = 1) => { if (!version || outdated(version)) snooze(days); setDue(false); useUI.setState({ guide: false }) }
  return (
    <dialog ref={dialog} className="guide" aria-labelledby="guide" onCancel={e => { e.preventDefault(); close() }}>
      {shown && <div className="scroll">
        <IconButton className="close" label="Close" onClick={() => close()}><X size={20} /></IconButton>
        {version && !updatable(version) ? <Done onClose={() => close()} /> : browser() ? <Steps update={!!version} onLater={() => close()} onNever={() => close(3650)} /> : <Elsewhere onClose={() => close(3650)} />}
      </div>}
    </dialog>
  )
}

const pages: Record<Exclude<Browser, 'Firefox'>, string> = { Chrome: 'chrome://extensions', Edge: 'edge://extensions', Brave: 'brave://extensions', Opera: 'opera://extensions' }
function Steps({ update, onLater, onNever }: { update: boolean; onLater: () => void; onNever: () => void }) {
  const [at, go] = useState(0)
  const [busy, setBusy] = useState(false)
  const name = browser()!, firefox = name === 'Firefox', page = firefox ? 'about:debugging#/runtime/this-firefox' : pages[name]
  async function get() {
    setBusy(true)
    try { await downloadCompanion(); go(1) } catch (e) { toast(errorText(e)) } finally { setBusy(false) }
  }
  const step = (n: number, title: string, body: ReactNode) => (
    <li className={n === at ? 'now' : n < at ? 'done' : ''} aria-current={n === at ? 'step' : undefined}>
      <button type="button" className="num" aria-label={`Step ${n + 1}: ${title}`} onClick={() => go(n)}>{n < at ? <Check size={16} /> : n + 1}</button>
      <div><h3>{title}</h3>{n === at && <div className="body">{body}</div>}</div>
    </li>
  )
  const download = <button className="btn primary big" disabled={busy} onClick={() => void get()}><Download size={18} />{busy ? 'Preparing…' : 'Download'}</button>
  const address = <button className="address" onClick={() => copyText(page).then(() => toast('Copied. Now paste it into a new tab.'), e => toast(errorText(e)))}><code>{page}</code><Copy size={15} /></button>
  const waiting = <p className="waiting" role="status"><i /><i /><i />Waiting for the companion. This page notices by itself.</p>
  return <>
    <h2 id="guide">{update ? 'Update your companion' : 'One small helper, and your feeds come alive'}</h2>
    <p className="dim">{update ? 'There’s a new version. It takes the same steps, and replaces the old one.' : `Danbooru’s pictures, Pixiv, X, streams and news only talk to your own browser. The VoidSync companion lets ${name} show them here. It takes about a minute${firefox && !__SIGNED__ ? '' : ', once'}.`}</p>
    {firefox ? <ol>{__SIGNED__ ? <>
      {step(0, 'Add it to Firefox', <>
        <a className="btn primary big" href="/companion/firefox.xpi" onClick={() => go(1)}><Puzzle size={18} />Add to Firefox</a>
        <p>Firefox asks twice whether you want this. Say yes to both.</p></>)}
      {step(1, 'Connect it to this page', <>
        <p>Press the puzzle piece at the top right of Firefox, then <b>VoidSync companion</b>, and allow what it asks for.</p>
        {waiting}</>)}
    </> : <>
      {step(0, 'Download the companion', <>{download}<p className="dim">Still have the file from last time? Go straight to the second step.</p></>)}
      {step(1, 'Open Firefox’s page for this', <>
        <p>Copy this address, open a new tab, paste it at the top and press Enter. Browsers don’t let websites open it for you.</p>
        {address}
        <button className="btn primary" onClick={() => go(2)}>It’s open</button></>)}
      {step(2, 'Load the file there', <>
        <p>Press <b>Load Temporary Add-on…</b> and choose <b>{FIREFOX_FILE}</b> from your downloads.</p>
        {waiting}
        <p className="dim">Firefox forgets it when you close Firefox. Then repeat the last two steps.</p>
        <details><summary>How do I keep it for good?</summary>
          <p>Normal Firefox only keeps extensions that Mozilla has signed. <b>Firefox Developer Edition</b> keeps this one too: open <code>about:config</code>, set <code>xpinstall.signatures.required</code> to false, then open <code>about:addons</code>, press the gear and choose “Install Add-on From File”.</p></details></>)}
    </>}</ol> : <ol>
      {step(0, 'Download the companion', download)}
      {step(1, `Open ${name}’s extensions page`, <>
        <p>Copy this address, open a new tab, paste it at the top and press Enter. Browsers don’t let websites open it for you.</p>
        {address}
        <p>There, switch on <b>Developer mode</b>{name === 'Edge' ? ', on the left side' : ' in the top right corner'}. It only means you can add this file yourself.</p>
        <button className="btn primary" onClick={() => go(2)}>It’s on</button></>)}
      {step(2, 'Drag the file onto that page', <>
        <Scene />
        <p>Press the downloads button at the top of {name}, then drag <b>voidsync-companion.zip</b> into the middle of the extensions page and let go. Don’t unpack it.</p>
        {waiting}
        <details><summary>Dragging doesn’t work?</summary>
          <p>Right-click the file, unpack it, and keep the folder. On the extensions page, press “Load unpacked” and choose that folder.</p></details>
        {update && <details><summary>Do you see the companion twice?</summary><p>Remove the one with the lower version number.</p></details>}</>)}
    </ol>}
    <footer><button className="btn ghost" onClick={onLater}>Not now</button><button className="btn ghost" onClick={onNever}>Don’t ask again</button></footer>
  </>
}

/** A little film of the third step. */
const Scene = () => (
  <div className="scene" aria-hidden>
    <div className="page"><span><i /><i /><i /></span><Puzzle size={34} /></div>
    <div className="file"><FileArchive size={26} /><MousePointer2 size={20} fill="currentColor" /></div>
  </div>
)

function Done({ onClose }: { onClose: () => void }) {
  const x = useX(s => s.state)
  const pixiv = () => { addEventListener('focus', () => void sourcesChanged(() => {}), { once: true }); openWindow('https://accounts.pixiv.net/login') }
  return (
    <div className="guide-done">
      <span className="tick"><Check size={38} /></span>
      <h2 id="guide">You’re all set</h2>
      <p className="dim">Your feeds now load from this browser. If you have accounts on these sites, sign in once and see your own feeds here. Both are optional.</p>
      <div className="row">
        {x === 'in' ? <span className="btn ghost"><Check size={16} />Signed in to X</span> : <button className="btn" onClick={signInToX}>Sign in to X</button>}
        <button className="btn" onClick={pixiv}>Sign in to Pixiv</button>
      </div>
      <button className="btn primary big" onClick={onClose}>Start exploring</button>
    </div>
  )
}
const Elsewhere = ({ onClose }: { onClose: () => void }) => (
  <div className="guide-done">
    <h2 id="guide">{isPhone() ? 'Feeds need a computer' : 'This browser can’t show every feed'}</h2>
    <p className="dim">Danbooru’s pictures, Pixiv, X, streams and news need the VoidSync companion, which runs in Chrome, Edge, Brave, Opera and Firefox (128 or newer) on a computer. Chats, friends and your canvas work everywhere.</p>
    <button className="btn primary" onClick={onClose}>Got it</button>
  </div>
)
