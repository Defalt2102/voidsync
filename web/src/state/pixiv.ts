/** Your Pixiv sign-in. The companion loads Pixiv with it, and Pixiv's page says whether there is one. VoidSync keeps nothing else of that page. */
import { useEffect } from 'react'
import { create } from 'zustand'
import { useCompanion, viaCompanion } from '../lib/companion.ts'
import { onServer, sourcesChanged } from '../lib/feeds.ts'
import { openWindow } from '../lib/inside.ts'
import { relayed } from '../lib/relay.ts'
import { toast } from './ui.ts'

/** A small page for everyone who may not see it, and it tells who may. */
const PAGE = 'https://www.pixiv.net/ranking.php?mode=daily_r18'
export type PixivState = 'none' | 'checking' | 'out' | 'in' | 'unsure'
/** `adult`: whether Pixiv shows R-18 works to this account. */
export const usePixiv = create<{ state: PixivState; adult: boolean }>(() => ({ state: 'none', adult: false }))

let asked = 0, pending: Promise<void> | null = null
/** Where Pixiv is loaded through the server, a sign-in plays no part. */
const possible = () => !!useCompanion.getState().version && !onServer() && !relayed(PAGE)
async function look() {
  asked = Date.now()
  const before = usePixiv.getState()
  if (!possible()) return usePixiv.setState({ state: 'none', adult: false })
  if (before.state === 'none') usePixiv.setState({ state: 'checking' })
  let state: PixivState = 'unsure', adult = false
  try {
    const res = await viaCompanion(PAGE), said = (await res.text()).match(/\blogin["']?\s*:\s*["'](yes|no)["']/)?.[1]
    if (said) state = said === 'yes' ? 'in' : 'out'
    adult = state === 'in' && res.ok
  } catch { /* offline */ }
  // A hiccup says nothing about the sign-in.
  if (state === 'unsure' && ['in', 'out'].includes(before.state)) return
  usePixiv.setState({ state, adult })
  // What was loaded before was meant for someone else.
  if (['in', 'out'].includes(before.state) && (before.state !== state || before.adult !== adult)) void sourcesChanged(() => {})
}
const check = () => (pending ??= look().finally(() => { pending = null }))
useCompanion.subscribe((s, p) => { if (s.version !== p.version && asked) void check() })

/** The state, kept current while something shows it: signing in or out elsewhere counts on coming back. */
export function usePixivState() {
  useEffect(() => {
    const again = () => { if (Date.now() - asked > 10_000) void check() }
    if (usePixiv.getState().state === 'none') void check(); else again()
    addEventListener('focus', again)
    return () => removeEventListener('focus', again)
  }, [])
  return usePixiv()
}

let waiting = 0
/** Opens a page of Pixiv's in a small window, and notices when what was meant to happen there did. */
function follow(url: string, done: () => boolean, said: string) {
  openWindow(url)
  clearInterval(waiting)
  const until = Date.now() + 10 * 60_000
  waiting = window.setInterval(async () => {
    const back = document.hasFocus()
    await check()
    if (done()) toast(said)
    if (done() || back || Date.now() > until) clearInterval(waiting)
  }, 3000)
}
export const signInToPixiv = () => follow('https://accounts.pixiv.net/login', () => usePixiv.getState().state === 'in', 'You’re signed in to Pixiv. You can close its window.')
export const allowOnPixiv = () => follow('https://www.pixiv.net/settings/viewing', () => usePixiv.getState().adult, 'Pixiv now shows R-18 works to you.')
