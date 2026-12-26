/** The bot's one connection to Discord. Emotes, linked chats and “Send to VoidSync” in Discord all listen here and ask through it. The token never leaves this file. */
import { WebSocket } from 'ws'
import { HttpError } from './http.ts'

const GATEWAY = 'wss://gateway.discord.gg/?v=10&encoding=json', API = 'https://discord.com/api/v10'
/** Servers joined and left, and changes of emotes and channels. */
const ALWAYS = (1 << 0) | (1 << 3)
/** Messages in channels, and what they say. Only asked for once a chat is linked. */
const MESSAGES = (1 << 9) | (1 << 15)
/** Closed for good: trying again wouldn't help. */
const FINAL: Record<number, string> = { 4004: 'DISCORD_BOT_TOKEN isn’t valid. Copy it again from the Bot page of your Discord application.', 4013: 'Discord refused the connection.', 4014: 'Discord refused the connection.' }

/** What Discord says no to. `code` is Discord's own. `final`: trying again wouldn't help. */
export class Refused extends HttpError {
  code: number
  final: boolean
  constructor(message: string, status: number, code = 0) { super(502, message); this.code = code; this.final = status >= 400 && status < 500 && status !== 429 && status !== 408 }
}

export type Line = ReturnType<typeof gateway>
export function gateway(token = process.env.DISCORD_BOT_TOKEN, o: { url?: string; api?: string } = {}) {
  const listeners: ((type: string, d: any) => void)[] = []
  let ws: WebSocket | null = null, timer: NodeJS.Timeout | undefined, tries = 0, stopped = !token, reading = false
  const line = {
    /** Whether there's a bot at all. */
    on: !!token,
    /** Its application's ID, once connected. */
    app: null as string | null,
    /** Discord doesn't let the bot read messages. */
    refused: false,
    listen(fn: (type: string, d: any) => void) { listeners.push(fn) },
    /** Whether messages are needed. Discord takes that only when connecting. */
    read(on: boolean) {
      // Allowed by now, perhaps.
      if (on && line.refused) { line.refused = false; reading = false }
      if (reading === on) return
      reading = on; tries = 0
      if (ws?.readyState === WebSocket.OPEN) ws.close(1000)
    },
    async ask(method: string, path: string, body?: unknown): Promise<any> {
      for (let n = 0; ; n++) {
        let res: Response
        const form = body instanceof FormData
        try {
          res = await fetch((o.api ?? API) + path, {
            method, redirect: 'error', signal: AbortSignal.timeout(form ? 60_000 : 12_000), ...(body !== undefined && { body: form ? body as FormData : JSON.stringify(body) }),
            headers: { ...(token && { Authorization: `Bot ${token}` }), 'User-Agent': 'DiscordBot (VoidSync, 1.0)', ...(body !== undefined && !form && { 'Content-Type': 'application/json' }) },
          })
        } catch { throw new HttpError(502, 'Can’t reach Discord right now.') }
        const said: any = await res.json().catch(() => null)
        if (res.ok) return said
        const wait = (Number(said?.retry_after) || 1) * 1000
        if (res.status === 429 && n < 4 && wait < 30_000) { await new Promise(r => setTimeout(r, wait + 50)); continue }
        // Without the address, which can hold keys.
        console.warn(`[Discord] HTTP ${res.status} to ${method} ${path.split('/')[1]}, code ${said?.code ?? 'none'}`)
        throw new Refused(`Discord refused the request (HTTP ${res.status}).`, res.status, said?.code)
      }
    },
    stop() { stopped = true; clearTimeout(timer); ws?.terminate() },
  }
  function open() {
    if (stopped) return
    const socket = ws = new WebSocket(o.url ?? GATEWAY, { handshakeTimeout: 15_000 })
    let seq: number | null = null, answered = true, beat: NodeJS.Timeout | undefined
    const send = (op: number, d: unknown) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op, d })) }
    const heart = () => { if (!answered) return socket.terminate(); answered = false; send(1, seq) }
    socket.on('message', raw => {
      try {
        const m = JSON.parse(String(raw))
        if (m.s) seq = m.s
        if (m.op === 0) {
          if (m.t === 'READY') { tries = 0; line.app = String(m.d.application.id) }
          for (const fn of listeners) fn(m.t, m.d)
        } else if (m.op === 1) send(1, seq)
        else if (m.op === 11) answered = true
        else if (m.op === 7 || m.op === 9) socket.close()
        else if (m.op === 10) {
          clearInterval(beat); beat = setInterval(heart, m.d.heartbeat_interval); beat.unref()
          send(2, { token, intents: ALWAYS | (reading && !line.refused ? MESSAGES : 0), properties: { os: 'linux', browser: 'voidsync', device: 'voidsync' } })
        }
      } catch (e) { console.warn('[Discord] Unexpected message:', (e as Error).message) }
    })
    socket.on('error', () => {})
    socket.on('close', code => {
      clearInterval(beat)
      // Reading messages has to be allowed in the application's settings. Emotes shouldn't stop working over it.
      if (code === 4014 && reading && !line.refused) { line.refused = true; for (const fn of listeners) fn('REFUSED', null) }
      else if (FINAL[code]) { stopped = true; console.warn(`[Discord] ${FINAL[code]}`) }
      // Discord allows 1,000 sign-ins a day, so never hurry.
      if (!stopped) { timer = setTimeout(open, code === 1000 && !tries++ ? 500 : Math.min(300_000, 5000 * 2 ** tries++)); timer.unref() }
    })
  }
  // Once everyone who listens is there.
  setImmediate(open)
  return line
}
