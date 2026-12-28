/** VoidSync inside Discord: signs in with Discord, then shows the watchroom of the channel. The server's side is server/discordroom.ts. */
import { useEffect, useRef, useState } from 'react'
import { DiscordSDK } from '@discord/embedded-app-sdk'
import { MotionConfig } from 'motion/react'
import { ExternalLink, Play } from 'lucide-react'
import type { Room } from '../../../shared/types.ts'
import { Inside } from '../blocks/room.tsx'
import { api, errorText, get } from '../lib/api.ts'
import { INSTANCE, setHome } from '../lib/discordframe.ts'
import { needRooms, roomCall, useRooms } from '../state/rooms.ts'
import { boot, useSession } from '../state/session.ts'
import { Toasts } from './Toasts.tsx'
import './in-discord.css'

/** What Discord didn't let the page load, by kind and site. Discord's sandbox decides, so it's worth knowing in the console too. */
const stopped = new Set<string>()
let onStopped = () => {}
document.addEventListener('securitypolicyviolation', e => {
  const what = `${e.effectiveDirective} ${e.blockedURI.replace(/^(https?:\/\/[^/]+).*/, '$1')}`
  if (stopped.has(what)) return
  stopped.add(what); console.warn(`[VoidSync] Discord blocked ${what}`); onStopped()
})

class Told extends Error {}
const soon = <T,>(p: Promise<T>, ms: number, why: string) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Told(why)), ms))])
/** Made once: Discord greets each page only one time. */
let made: { sdk: DiscordSDK; client: string; home: string } | null = null
async function greet() {
  if (made) return made
  const { client, home } = await get<{ client: string | null; home: string }>('/discord/activity')
  if (!client) throw new Told('This VoidSync isn’t set up for Discord yet. It needs a client ID, a client secret and a bot token.')
  setHome(home)
  const sdk = new DiscordSDK(client, { disableConsoleLogOverride: true })
  await soon(sdk.ready(), 15_000, 'Discord doesn’t answer. Close VoidSync here and open it again.')
  return (made = { sdk, client, home })
}

type Step = { at: 'wait' } | { at: 'ask'; ticket: string; name: string } | { at: 'failed'; why: string } | { at: 'room'; id: number }
export function InDiscord() {
  const [step, setStep] = useState<Step>({ at: 'wait' }), begun = useRef(false)
  const me = useSession(s => s.me), closed = useSession(s => s.closed)
  const attempt = async (what: () => Promise<Step>) => {
    setStep({ at: 'wait' })
    try { setStep(await what()) } catch (e) {
      // Discord's own errors are plain objects.
      setStep({ at: 'failed', why: e instanceof Error ? errorText(e) : 'You need to allow VoidSync to know who you are on Discord. It only gets your name, picture and banner.' })
    }
  }
  async function enter(): Promise<Step> {
    await boot()
    const { me, error, closed } = useSession.getState()
    if (closed) throw new Told(closed)
    if (!me) throw new Told(error ?? 'Discord didn’t keep you signed in. Try again.')
    if (me.mustChange) throw new Told('Your password was reset. Open VoidSync in your browser and choose a new one first.')
    const room = await api<Room>('POST', '/discord/activity/room', { instance: INSTANCE })
    needRooms()
    return { at: 'room', id: room.id }
  }
  async function begin(): Promise<Step> {
    const { sdk, client } = await greet()
    // Asks only the first time.
    const { code } = await sdk.commands.authorize({ client_id: client, response_type: 'code', state: '', prompt: 'none', scope: ['identify'] })
    const said = await api<{ ticket?: string; name: string }>('POST', '/discord/activity', { code })
    return said.ticket ? { at: 'ask', ticket: said.ticket, name: said.name } : enter()
  }
  useEffect(() => { if (!begun.current) { begun.current = true; void attempt(begin) } }, [])
  const browser = () => { if (made) void made.sdk.commands.openExternalLink({ url: made.home }).catch(() => {}) }

  const over = step.at === 'room' && !me ? closed ?? 'You were signed out.' : null
  return (
    <MotionConfig reducedMotion="user">
      <main className="in-discord">
        {step.at === 'room' && !over ? <Watch id={step.id} onBrowser={browser} onAgain={() => void attempt(enter)} /> : <div className="ind-door">
          <img src="/logo.svg" alt="" />
          {step.at === 'wait' ? <p role="status">Opening the watchroom…</p> : step.at === 'ask' ? <>
            <h1>Hi {step.name}</h1><p>Your Discord account isn’t linked with a VoidSync account yet.</p>
            <button type="button" className="btn primary big" onClick={() => void attempt(async () => { await api('POST', '/discord/activity/new', { ticket: step.ticket }); return enter() })}>I’m new here, come in</button>
            <p className="dim">Already on VoidSync? Open it in your browser, link Discord in your profile, then try again here. Otherwise you end up with two accounts.</p>
            <div className="ind-row"><button type="button" className="btn" onClick={browser}><ExternalLink size={16} />Open in browser</button><button type="button" className="btn" onClick={() => void attempt(begin)}>I’ve linked it</button></div>
          </> : <><p role="alert">{over ?? (step.at === 'failed' ? step.why : '')}</p><button type="button" className="btn primary" onClick={() => void attempt(begin)}>Try again</button></>}
        </div>}
        <Toasts />
      </main>
    </MotionConfig>
  )
}

function Watch({ id, onBrowser, onAgain }: { id: number; onBrowser: () => void; onAgain: () => void }) {
  const room = useRooms(s => s.rooms[id]), loaded = useRooms(s => s.loaded), [, look] = useState(0)
  useEffect(() => { onStopped = () => look(n => n + 1); return () => { onStopped = () => {} } }, [])
  if (!loaded) return <div className="ind-door"><p role="status">Opening the watchroom…</p></div>
  if (!room) return <div className="ind-door"><p>You’re not in this watchroom anymore.</p><button type="button" className="btn primary" onClick={onAgain}>Come back in</button></div>
  const player = room.state.video && [...stopped].some(s => /^(frame|child|media|default)-src/.test(s) && sameSite(s.split(' ')[1], room.state.video!.url))
  return <>
    {player && <p className="ind-note" role="alert"><span>Discord doesn’t let this site’s player in. It plays in VoidSync itself.</span><button type="button" className="btn" onClick={onBrowser}><ExternalLink size={16} />Open in browser</button></p>}
    {/* What the menu offers needs the rest of VoidSync. */}
    <div className={`ind-room ${player ? 'shut' : ''}`} onContextMenuCapture={e => e.stopPropagation()}><Inside room={room} blockId="" /></div>
    {!room.state.video && <button type="button" className="btn ind-test" onClick={() => void roomCall('POST', `${id}/videos`, { url: `${made!.home}/discord-test.webm`, later: false })}><Play size={15} />Play the test clip</button>}
  </>
}
/** Whether a blocked address belongs to the site a link is from: YouTube's player is on youtube-nocookie.com. */
function sameSite(blocked: string, url: string) {
  const of = (u: string) => { try { return new URL(u).hostname.replace('youtu.be', 'youtube').replace('youtube-nocookie', 'youtube').split('.').filter(p => !['www', 'com', 'tv', 'player', 'embed', 'w', 'm'].includes(p)).join('.') } catch { return '' } }
  const a = of(blocked)
  return !!a && a === of(url)
}
