/**
 * Emotes for everyone here, from every Discord server the bot was invited to.
 * Its connection (gateway.ts) tells at once when emotes or servers change. This needs no permissions.
 */
import { Router } from 'express'
import type { EmoteServer } from '../shared/emotes.ts'
import type { Line } from './gateway.ts'
import type { Hub } from './hub.ts'

export function emotes(hub: Hub, line: Pick<Line, 'listen'>) {
  const r = Router()
  const servers = new Map<string, EmoteServer>()
  const list = () => [...servers.values()].filter(s => s.emotes.length).sort((a, b) => a.name.localeCompare(b.name))
  r.get('/emotes', (_req, res) => { res.json(list()) })
  let told = '[]'

  const changed = () => {
    const now = JSON.stringify(list())
    if (now === told) return
    told = now
    hub.all({ t: 'emotes', servers: list() })
  }
  const pick = (all: any[]) => all.filter(e => e.id && e.name && e.available !== false).map(e => ({ id: String(e.id), name: String(e.name), animated: !!e.animated }))
  function event(type: string, d: any) {
    if (type === 'READY') {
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
  line.listen(event)
  return { router: r }
}
