/** How a user looks to others, and who gets to see changes to them. */
import type { DB } from './db.ts'
import type { Me, User } from '../shared/types.ts'

export const toUser = (r: any): User => ({
  id: r.id, username: r.username, displayName: r.display_name, hue: r.hue,
  avatar: r.avatar ? `/api/files/${r.avatar}` : null,
  banner: r.discord_banner ? `/api/users/${r.id}/banner?v=${r.discord_banner}` : r.discord_accent != null ? `#${r.discord_accent.toString(16).padStart(6, '0')}` : null,
})
export const toMe = (r: any): Me => ({ ...toUser(r), theme: r.theme, discord: r.discord_name, seen: r.seen_version, explicit: !!r.explicit, admin: !!r.admin, mustChange: !!r.must_change, receipts: !!r.receipts })
export const findUser = (db: DB, id: number) => db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any

/** Who sees whether someone is here: friends, and everyone in the same group chat. */
export const watcherIds = (db: DB, id: number): number[] => (db.prepare(`
  SELECT addressee id FROM friendships WHERE requester = ?1 AND accepted = 1 UNION SELECT requester FROM friendships WHERE addressee = ?1 AND accepted = 1
  UNION SELECT b.user_id FROM members a JOIN conversations c ON c.id = a.conversation_id AND c.type = 'group' JOIN members b ON b.conversation_id = c.id WHERE a.user_id = ?1 AND b.user_id != ?1`).all(id) as any[]).map(r => r.id)

/** Friends, open requests, and everyone sharing a chat, a checklist or a watchroom. */
export const contactIds = (db: DB, id: number): number[] => (db.prepare(`
  SELECT addressee id FROM friendships WHERE requester = ?1 UNION SELECT requester FROM friendships WHERE addressee = ?1
  UNION SELECT b.user_id FROM members a JOIN members b ON b.conversation_id = a.conversation_id WHERE a.user_id = ?1 AND b.user_id != ?1
  UNION SELECT b.user_id FROM list_members a JOIN list_members b ON b.list_id = a.list_id WHERE a.user_id = ?1 AND b.user_id != ?1
  UNION SELECT b.user_id FROM room_members a JOIN room_members b ON b.room_id = a.room_id WHERE a.user_id = ?1 AND b.user_id != ?1`).all(id) as any[]).map(r => r.id)
