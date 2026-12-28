import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, test } from 'node:test'
import { WebSocketServer, type WebSocket } from 'ws'
import { emotes } from '../server/emotes.ts'
import { gateway } from '../server/gateway.ts'
import { inWords, isEmote, readEmote, written } from '../shared/emotes.ts'

const discord = new WebSocketServer({ port: 0 }), sent: any[] = [], got: any[] = []
let bot: WebSocket
discord.on('connection', ws => { bot = ws; ws.on('message', m => { const x = JSON.parse(String(m)); got.push(x); if (x.op === 1) ws.send('{"op":11}') }); ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 40 } })) })
const e = gateway('token', { url: `ws://localhost:${(discord.address() as AddressInfo).port}` })
emotes({ all: (x: any) => sent.push(x) } as any, e)
after(() => { e.stop(); discord.close(); bot.terminate() })
const until = async (what: () => unknown) => { for (let i = 0; i < 100 && !what(); i++) await new Promise(r => setTimeout(r, 10)); assert.ok(what()) }
const say = (t: string, d: unknown) => bot.send(JSON.stringify({ op: 0, s: 7, t, d }))
const emoji = (id: string, name: string, more = {}) => ({ id, name, animated: false, available: true, ...more })

test('emotes: follow the bot’s servers live', async () => {
  await until(() => got.find(m => m.op === 2))
  assert.deepEqual([got[0].d.token, got[0].d.intents], ['token', 9])
  say('READY', { application: { id: '1' }, guilds: [{ id: '10' }] })
  say('GUILD_CREATE', { id: '10', name: 'Void', emojis: [emoji('111111', 'blob'), emoji('222222', 'lost', { available: false })] })
  await until(() => sent.length === 1)
  assert.deepEqual(sent[0].servers, [{ id: '10', name: 'Void', emotes: [{ id: '111111', name: 'blob', animated: false }] }])
  say('GUILD_EMOJIS_UPDATE', { guild_id: '10', emojis: [emoji('333333', 'wave', { animated: true })] })
  await until(() => sent.length === 2)
  assert.equal(sent[1].servers[0].emotes[0].name, 'wave')
  // An outage changes nothing, leaving the server does.
  say('GUILD_DELETE', { id: '10', unavailable: true }); say('GUILD_DELETE', { id: '10' })
  await until(() => sent.length === 3)
  assert.deepEqual(sent[2].servers, [])
  await until(() => got.some(m => m.op === 1 && m.d === 7))
})
test('emotes: how they are written', () => {
  const wave = { id: '333333', name: 'wave', animated: true }
  assert.equal(written(wave), '<a:wave:333333>')
  assert.deepEqual(readEmote(written(wave)), wave)
  assert.equal(inWords('hi <a:wave:333333> <:x>'), 'hi :wave: <:x>')
  assert.deepEqual([isEmote('<:a_b:12345>'), isEmote('<:a_b:12345>x'), isEmote('<:a"b:12345>')], [true, false, false])
})
