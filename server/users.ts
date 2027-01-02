/** How a user looks to others, and who gets to see changes to them. */
import { z } from 'zod'
import { readLook } from '../shared/look.ts'
import type { DB } from './db.ts'
import type { Me, Share, User } from '../shared/types.ts'

/** What people can own together (joint.ts). The tables are named after these: `lists` and `list_members`, and so on. */
export const JOINTS = ['list', 'room', 'album', 'drawing', 'countdown', 'game', 'desk', 'gallery', 'tier'] as const

export const toUser = (r: any): User => ({
  id: r.id, username: r.username, displayName: r.display_name, hue: r.hue,
  mode: r.mode, status: r.status_until && r.status_until <= Date.now() ? '' : r.status, focus: r.focus_until > Date.now() ? { until: r.focus_until, text: r.focus_text, group: r.focus_group } : null, flair: r.flair ?? '',
  avatar: r.avatar ? `/api/files/${r.avatar}` : null,
  banner: r.cover ? `/api/files/${r.cover}` : r.discord_banner ? `/api/users/${r.id}/banner?v=${r.discord_banner}` : r.discord_accent != null ? `#${r.discord_accent.toString(16).padStart(6, '0')}` : null,
})
export const toMe = (r: any): Me => ({ ...toUser(r), statusUntil: r.status_until > Date.now() ? r.status_until : null, theme: r.theme, accent: r.accent, look: readLook(r.look), discord: r.discord_name, seen: r.seen_version, offered: !!r.discord_offered, explicit: !!r.explicit, admin: !!r.admin, mustChange: !!r.must_change, bio: r.bio, watching: !!r.watching, shares: (r.shares || '').split(',').filter(Boolean) as Share[], birthday: r.birthday, progress: !!r.progress, view: r.view === 'app' ? 'app' : 'canvas', pronouns: r.pronouns, widgets: JSON.parse(r.widgets || '[]'), sharesTo: r.shares_to ? JSON.parse(r.shares_to) : null, cover: !!r.cover })
/** Stands in as the author of what people without an account wrote on Discord. Nobody can be called that, sign in with it or find it. */
export const ELSEWHERE = ':discord'
export function elsewhere(db: DB): number {
  const known = db.prepare('SELECT id FROM users WHERE username = ?').get(ELSEWHERE) as any
  return known?.id ?? Number(db.prepare("INSERT INTO users (username, display_name, hue, pass, locked, created) VALUES (?, 'Discord', 275, ?, 1, ?)").run(ELSEWHERE, `00:${'00'.repeat(64)}`, Date.now()).lastInsertRowid)
}
export const findUser = (db: DB, id: number) => db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any

/** Who sees whether someone is here: friends, and everyone in the same group chat, unless one of them blocked the other. */
export const watcherIds = (db: DB, id: number): number[] => (db.prepare(`
  SELECT id FROM (SELECT addressee id FROM friendships WHERE requester = ?1 AND accepted = 1 UNION SELECT requester FROM friendships WHERE addressee = ?1 AND accepted = 1
  UNION SELECT b.user_id FROM members a JOIN conversations c ON c.id = a.conversation_id AND c.type != 'dm' JOIN members b ON b.conversation_id = c.id WHERE a.user_id = ?1 AND b.user_id != ?1)
  WHERE NOT EXISTS (SELECT 1 FROM barred WHERE (user_id = ?1 AND other = id) OR (user_id = id AND other = ?1))`).all(id) as any[]).map(r => r.id)

/** Friends, open requests, and everyone sharing a chat or anything people own together. */
export const contactIds = (db: DB, id: number): number[] => (db.prepare(`
  SELECT addressee id FROM friendships WHERE requester = ?1 UNION SELECT requester FROM friendships WHERE addressee = ?1
  UNION SELECT b.user_id FROM members a JOIN members b ON b.conversation_id = a.conversation_id WHERE a.user_id = ?1 AND b.user_id != ?1
  ${JOINTS.map(k => `UNION SELECT b.user_id FROM ${k}_members a JOIN ${k}_members b ON b.${k}_id = a.${k}_id WHERE a.user_id = ?1 AND b.user_id != ?1`).join('\n  ')}`).all(id) as any[]).map(r => r.id)
/** A birthday, without the year. */
export const dayOfYear = z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/).refine(d => +d.slice(3) <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][+d.slice(0, 2) - 1], 'That month doesn’t have this day.')
