/**
 * Emotes for everyone here, from every Discord server the bot was invited to.
 * The bot holds one connection to Discord, which tells at once when emotes or servers change. It needs no permissions and gets no messages.
 */
import { Router } from 'express'
import { WebSocket } from 'ws'
import type { EmoteServer } from '../shared/emotes.ts'
import type { Hub } from './hub.ts'

const GATEWAY = 'wss://gateway.discord.gg/?v=10&encoding=json'
/** Servers joined and left, and changes of emotes. */
const INTENTS = (1 << 0) | (1 << 3)
/** Closed for good: trying again wouldn't help. */
const FINAL: Record<number, string> = { 4004: 'DISCORD_BOT_TOKEN isn’t valid. Copy it again from the Bot page of your Discord application.', 4013: 'Discord refused the connection.', 4014: 'Discord refused the connection.' }

export function emotes(hub: Hub, token = process.env.DISCORD_BOT_TOKEN, gateway = GATEWAY) {
  const r = Router()
  const servers = new Map<string, EmoteServer>()
  const list = () => [...servers.values()].filter(s => s.emotes.length).sort((a, b) => a.name.localeCompare(b.name))
  r.get('/emotes', (_req, res) => { res.json(list()) })
  let ws: WebSocket | null = null, timer: NodeJS.Timeout | undefined, tries = 0, stopped = !token, told = '[]'

  const changed = () => {
    const now = JSON.stringify(list())
    if (now === told) return
    told = now
    hub.all({ t: 'emotes', servers: list() })
  }
  const pick = (all: any[]) => all.filter(e => e.id && e.name && e.available !== false).map(e => ({ id: String(e.id), name: String(e.name), animated: !!e.animated }))
  function event(type: string, d: any) {
    if (type === 'READY') {
      tries = 0
      const now = new Set(d.guilds.map((g: any) => g.id))
      for (const id of servers.keys()) if (!now.has(id)) servers.delete(id)
      if (!now.size) console.log(`[Discord] The bot isn’t in a server yet. Invite it: https://discord.com/oauth2/authorize?client_id=${d.application.id}&scope=bot&permissions=0`)
    } else if (type === 'GUILD_CREATE') {
      if (!servers.has(d.id)) console.log(`[Discord] Emotes from “${d.name}”: ${d.emojis.length}`)
      servers.set(d.id, { id: d.id, name: d.name, emotes: pick(d.emojis) })
    } else if (type === 'GUILD_UPDATE' && servers.has(d.id)) servers.get(d.id)!.name = d.name
    else if (type === 'GUILD_EMOJIS_UPDATE' && servers.has(d.guild_id)) servers.get(d.guild_id)!.emotes = pick(d.emojis)
    // An outage also arrives as "deleted", but then the emotes still work.
    else if (type === 'GUILD_DELETE' && !d.unavailable) servers.delete(d.id)
    else return
    changed()
  }
  function open() {
    if (stopped) return
    const socket = ws = new WebSocket(gateway, { handshakeTimeout: 15_000 })
    let seq: number | null = null, answered = true, beat: NodeJS.Timeout | undefined
    const send = (op: number, d: unknown) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op, d })) }
    const heart = () => { if (!answered) return socket.terminate(); answered = false; send(1, seq) }
    socket.on('message', raw => {
      try {
        const m = JSON.parse(String(raw))
        if (m.s) seq = m.s
        if (m.op === 0) event(m.t, m.d)
        else if (m.op === 1) send(1, seq)
        else if (m.op === 11) answered = true
        else if (m.op === 7 || m.op === 9) socket.close()
        else if (m.op === 10) {
          clearInterval(beat); beat = setInterval(heart, m.d.heartbeat_interval); beat.unref()
          send(2, { token, intents: INTENTS, properties: { os: 'linux', browser: 'voidsync', device: 'voidsync' } })
        }
      } catch (e) { console.warn('[Discord] Unexpected message:', (e as Error).message) }
    })
    socket.on('error', () => {})
    socket.on('close', code => {
      clearInterval(beat)
      if (FINAL[code]) { stopped = true; console.warn(`[Discord] ${FINAL[code]}`) }
      // Discord allows 1,000 sign-ins a day, so never hurry.
      if (!stopped) { timer = setTimeout(open, Math.min(300_000, 5000 * 2 ** tries++)); timer.unref() }
    })
  }
  open()
  return { router: r, stop() { stopped = true; clearTimeout(timer); ws?.terminate() } }
}
