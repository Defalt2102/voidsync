/** Arrows that do something, also while nobody's here. What each does, and between which blocks: shared/wires.ts. */
import { boardOfBlock } from '../shared/bots.ts'
import { doing } from '../shared/wires.ts'
import type { Block, RoomState, RoomVideo, Piece } from '../shared/types.ts'
import type { DB } from './db.ts'
import type { Hub } from './hub.ts'
import { jointPeople } from './joint.ts'
import { withLine } from '../shared/merge.ts'

/** Songs skipped sooner than this weren't really played. */
const LISTENED = 12_000
const MAX_NOTE = 40_000, AGAIN = 10 * 60_000
interface Found { /** Whose board it's on, or null on a shared one. */ owner: number | null; desk: number | null; to: Block; from: Block; arrow: { chat?: unknown } }

export function wires(db: DB, hub: Hub, listened = LISTENED) {
  /** Arrows that do this: on these people's own boards, and on shared ones. */
  function find(what: string, people: number[]): Found[] {
    const sign = `"does":"${what}"`, out: Found[] = []
    const through = (data: string, owner: number | null, desk: number | null, block: (id: string) => string | undefined) => {
      const from = JSON.parse(data) as Block
      for (const [k, arrow] of Object.entries(from.config) as [string, any][]) {
        if (!k.startsWith('arrow:') || arrow?.does !== what || typeof arrow.to !== 'string') continue
        const there = block(arrow.to), to = there && (JSON.parse(there) as Block)
        if (to && !from.config.pin && !to.config.pin && boardOfBlock(from) === boardOfBlock(to) && doing(from, arrow, to)?.id === what) out.push({ owner, desk, from, to, arrow })
      }
    }
    for (const r of db.prepare('SELECT user_id, data FROM blocks WHERE user_id IN (SELECT value FROM json_each(?)) AND instr(data, ?)').all(JSON.stringify(people), sign) as any[])
      through(r.data, r.user_id, null, id => (db.prepare('SELECT data FROM blocks WHERE user_id = ? AND id = ?').get(r.user_id, id) as any)?.data)
    for (const r of db.prepare('SELECT desk_id, data FROM desk_blocks WHERE instr(data, ?)').all(sign) as any[])
      through(r.data, null, r.desk_id, id => (db.prepare('SELECT data FROM desk_blocks WHERE desk_id = ? AND id = ?').get(r.desk_id, id) as any)?.data)
    return out
  }
  /** Who an arrow works for: whoever's board it's on, or everyone on a shared one. */
  const behind = (f: Found) => (f.desk ? jointPeople(db, 'desk', f.desk) : [f.owner!])
  /** Each on its own, and never in the way of what set it off. */
  function each(list: Found[], job: (f: Found) => void) {
    for (const f of list) try { job(f) } catch (e: any) { if (!(e?.status < 500)) console.error('An arrow failed:', e) }
  }

  hub.sent = (c, m) => {
    const a = m.attachment
    const pics = (a?.kind === 'stack' ? a.items : a ? [a] : []).filter((p): p is Piece => p.kind === 'image' || p.kind === 'art')
    if (!pics.length) return
    each(find('collect', c.desk_id ? [] : jointMembers(c.id)), f => {
      if (c.desk_id ? f.desk !== c.desk_id || f.from.type !== 'deskchat' : f.arrow.chat !== c.id || f.from.type !== 'chat') return
      pics.forEach((p, i) => hub.addPicture(f.owner ?? m.userId, f.to, f.desk, `msg-${String(m.id).padStart(8, '0')}${a!.kind === 'stack' ? `-${i}` : ''}`, m.userId, p))
    })
  }
  const jointMembers = (id: number) => (db.prepare('SELECT user_id FROM members WHERE conversation_id = ?').all(id) as any[]).map(x => x.user_id as number)

  hub.planned = (s, by) => {
    const admins = new Set((db.prepare('SELECT id FROM users WHERE admin = 1').all() as any[]).map(a => a.id as number)), text = `${s.about ? `${s.about}: ` : ''}${s.text}`.replace(/\s+/g, ' ')
    // What someone wrote is for them and the admins. On a shared board, only if that's everyone there, or they are on it themselves.
    each(find('todo', [...admins, s.by]), f => {
      const who = behind(f), list = Number(f.to.config.list)
      if (f.desk && !who.includes(s.by) && !(who.includes(by) && who.every(u => admins.has(u)))) return
      if (list && jointPeople(db, 'list', list).some(u => who.includes(u))) hub.addEntry(list, `idea-${s.id}`, text)
    })
  }

  const said = new Map<string, number>()
  hub.live = (user, desk, audience, title) => {
    const chats = new Set<number>(), name = desk && (db.prepare('SELECT name FROM desks WHERE id = ?').get(desk) as any)?.name
    each(find('live', [user]), f => {
      if (f.desk && !behind(f).includes(user)) return
      const chat = f.to.type === 'deskchat' ? (db.prepare('SELECT id FROM conversations WHERE desk_id = ?').get(f.desk) as any)?.id : f.arrow.chat, key = `${user}/${chat}`
      if (!Number.isSafeInteger(chat) || chats.has(chat) || (said.get(key) ?? 0) > Date.now() - AGAIN) return
      // Not where nobody could watch.
      if (!(f.desk ? behind(f) : jointMembers(chat)).some(u => audience.has(u))) return
      chats.add(chat); said.set(key, Date.now())
      hub.say(chat, user, `I’m live${desk && desk !== f.desk ? ` on “${name}”` : ''}${title ? `: ${title}` : f.desk ? '. Come and watch' : ''}`)
    })
  }

  /* ---------- Songs, written into a note ---------- */

  const songs = new Map<number, NodeJS.Timeout>()
  const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').trim()
  function write(room: number, song: { title?: string; url: string }) {
    const web = /^https:\/\/[^\s()]+$/.test(song.url), line = `- ${song.title ? (web ? `[${clean(song.title)}](${song.url})` : clean(song.title)) : song.url}`
    if (!song.title && !web) return
    each(find('songs', jointPeople(db, 'room', room)), f => {
      const mine = Number(f.from.config.room) || (f.desk ? (db.prepare('SELECT id FROM rooms WHERE desk_id = ?').get(f.desk) as any)?.id : 0)
      if (mine !== room || !jointPeople(db, 'room', room).some(u => behind(f).includes(u))) return
      append(f, line)
    })
  }
  function append(f: Found, line: string) {
    const row = (f.desk ? db.prepare('SELECT data FROM desk_blocks WHERE desk_id = ? AND id = ?').get(f.desk, f.to.id) : db.prepare('SELECT data FROM blocks WHERE user_id = ? AND id = ?').get(f.owner, f.to.id)) as any
    if (!row) return
    const b = JSON.parse(row.data) as Block, text = String(b.config.text ?? ''), next = withLine(text, line)
    if (next === text || next.length > MAX_NOTE) return
    b.config.text = next
    if (f.desk) {
      b.config.rev = (Number(b.config.rev) || 0) + 1
      db.prepare('UPDATE desk_blocks SET data = ? WHERE desk_id = ? AND id = ?').run(JSON.stringify(b), f.desk, b.id)
      hub.send(behind(f), { t: 'desk-blocks', desk: f.desk, by: 0, patch: { upsert: [b], remove: [] } })
    } else {
      db.prepare('UPDATE blocks SET data = ? WHERE user_id = ? AND id = ?').run(JSON.stringify(b), f.owner, b.id)
      // They may be typing in it right now, so their page puts the line into what it has.
      hub.send([f.owner!], { t: 'note-line', block: b.id, line, text: next })
    }
  }
  hub.played = (room, jam) => {
    clearTimeout(songs.get(room))
    songs.set(room, setTimeout(() => {
      songs.delete(room)
      try {
        if (jam) return write(room, jam)
        const row = db.prepare('SELECT state, queue FROM rooms WHERE id = ?').get(room) as any, v = row?.state && (JSON.parse(row.state) as RoomState).video
        // Its name may have been found meanwhile.
        if (v && !v.station) write(room, (JSON.parse(row.queue) as RoomVideo[]).find(q => q.id === v.id) ?? v)
      } catch { /* the server is shutting down */ }
    }, listened).unref())
  }
}
