/** Getting VoidSync as an app: a button where the browser offers it, or else the way there. */
import { useEffect, useState } from 'react'
import { AppWindow, Bell, Check, Download, Share2 } from 'lucide-react'
import { install, useApp } from '../lib/app.ts'
import { get } from '../lib/api.ts'
import { openProfile } from '../state/ui.ts'
import type { Program } from '../../../shared/types.ts'

const ua = navigator.userAgent, android = /Android/.test(ua), apple = /iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), firefox = /Firefox\//.test(ua)
function Way() {
  if (!window.isSecureContext) return <p>Browsers only install apps from addresses that start with https. This VoidSync is opened without it, so ask the person who runs it.</p>
  if (apple) return <ol><li>Tap the share button in Safari</li><li>Choose “Add to Home Screen”</li></ol>
  if (android) return firefox ? <ol><li>Tap the three dots in Firefox</li><li>Choose “Add app to Home screen”</li></ol> : <ol><li>Tap the three dots in your browser</li><li>Choose “Install app” or “Add to Home screen”</li></ol>
  if (/OPR\//.test(ua) || firefox) return <p>{firefox ? 'Firefox' : 'Opera'} doesn’t install websites as apps here. Open this address in Microsoft Edge, which every Windows has, or in Chrome, and come back to this page there. To see everything, that browser needs the companion too.</p>
  if (/Edg\//.test(ua)) return <ol><li>Open Edge’s menu, the three dots at the top right</li><li>Go to “More tools”, “Apps”, then “Install this site as an app”</li></ol>
  return <ol><li>Open your browser’s menu, the three dots at the top right</li><li>Go to “Cast, save and share”, then “Install page as app”</li></ol>
}
/** The one that's a program of its own, if this server hands it out. Inside of it, this isn't shown. */
function ForWindows() {
  const [p, setP] = useState<Program | null>(null)
  useEffect(() => { if (/Windows/.test(ua) && !('voidsyncProgram' in window)) void get<Program | null>('/desktop').then(setP, () => {}) }, [])
  return p && <><h3>The Windows program</h3>
    <p>With the companion built in, a place next to the clock, and shortcuts that work everywhere. It keeps itself up to date.</p>
    <a className="btn" href="/api/desktop/setup" download><Download size={16} />Download {p.version} ({Math.round(p.size / 1e6)} MB)</a>
    <p className="dim">Windows warns about it because it isn’t signed: choose “More info”, then “Run anyway”.</p></>
}
export function GetApp() {
  const { prompt, inside, done } = useApp()
  return (
    <section className="accounts get-app">
      <p className="dim">For Android and Windows, with its own icon and its own window. It’s the same VoidSync, always up to date, and takes almost no space.</p>
      <ul><li><AppWindow size={17} />Opens like any other app, without tabs or an address bar</li><li><Bell size={17} />The icon shows when something new is waiting</li>{android && <li><Share2 size={17} />“Share” in other apps can send pictures and links here</li>}</ul>
      {inside ? <p className="fine"><Check size={17} />You’re using it right now.</p> : done ? <p className="fine"><Check size={17} />Installed. Look for the planet among your apps.</p>
        : <><h3>Get it</h3>{prompt ? <button className="btn primary" onClick={() => void install()}><Download size={16} />Install VoidSync</button> : <Way />}</>}
      <ForWindows />
      <p className="dim">To be told about messages while it’s closed, turn on <button className="link" onClick={() => openProfile('notifications')}>notifications</button>.</p>
    </section>
  )
}
