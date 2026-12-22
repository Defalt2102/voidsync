/** Muting a chat, as a part of menus. */
import { AtSign, Bell, BellOff } from 'lucide-react'
import type { Conversation, Muted } from '../../../../shared/types.ts'
import type { Item } from '../../lib/menu.ts'
import { setMuted } from '../../state/social.ts'

const ways: [Muted, string, typeof Bell][] = [['no', 'Everything', Bell], ['pings', 'Only pings', AtSign], ['all', 'Nothing', BellOff]]
export const muteItem = (c: Conversation): Item => ({
  label: 'Notify me about', icon: c.muted === 'no' ? Bell : BellOff,
  more: ways.map(([w, label, icon]) => ({ label: w === c.muted ? `${label} (now)` : label, icon, run: () => setMuted(c.id, w) })),
})
