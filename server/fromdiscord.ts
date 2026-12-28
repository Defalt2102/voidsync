/** Reading a Discord message: its words as VoidSync writes them, and its pictures and videos. For linked chats and “Send to VoidSync” in Discord. */
import type { DB } from './db.ts'
import type { files } from './files.ts'
import { MAX_STACK } from '../shared/types.ts'

export interface Media { url: string; w: number; h: number; name: string; covered: boolean }
/** Discord keeps what's attached at this address only. Nothing is loaded from anywhere else. */
const OURS = /^https:\/\/cdn\.discordapp\.com\/(ephemeral-)?attachments\/[^\s"'\\<>]+$/
export const nameOf = (u: any): string => String(u?.global_name || u?.username || 'Someone').slice(0, 80)
export const avatarOf = (u: any): string | null => (/^\d+$/.test(u?.id) && /^\w{10,60}$/.test(u?.avatar ?? '') ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.webp?size=96` : null)
/** Forwarded messages lie inside the one that carries them. */
const inside = (m: any): any[] => [m, ...(m.message_snapshots ?? []).map((s: any) => s.message ?? {})]
const side = (n: unknown) => Math.min(20_000, Math.round(Number(n)))

export function mediaOf(m: any): Media[] {
  const of = (a: any, url = a?.url): Media[] => (OURS.test(url ?? '') && side(a.width) > 0 && side(a.height) > 0 ? [{ url, w: side(a.width), h: side(a.height), name: String(a.filename ?? ''), covered: /^SPOILER_/.test(a.filename ?? '') }] : [])
  return inside(m).flatMap(x => [...(x.attachments ?? []).flatMap((a: any) => of(a)), ...(x.embeds ?? []).flatMap((e: any) => of(e.image))]).slice(0, MAX_STACK)
}
/** `known` gives the username of someone who has an account here, so that they're pinged. */
export function wordsOf(m: any, known: (discordId: string) => string | undefined = () => undefined): string {
  const people = new Map(inside(m).flatMap(x => x.mentions ?? []).map((u: any) => [String(u.id), nameOf(u)]))
  const text = inside(m).map(x => String(x.content ?? '')).filter(Boolean).join('\n')
    .replace(/<@!?(\d+)>/g, (_, id) => `@${known(id) ?? people.get(id) ?? 'someone'}`).replace(/<@&\d+>/g, '@role').replace(/<#\d+>/g, '#channel')
    .replace(/<t:(\d{1,12})(?::\w)?>/g, (_, t) => new Date(+t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC')
  const shown = new Set(mediaOf(m).map(f => f.url)), extra = inside(m).flatMap(x => [
    ...(x.sticker_items ?? []).map((s: any) => `(sticker: ${s.name})`), ...(x.poll?.question?.text ? [`(poll: ${x.poll.question.text})`] : []),
    ...(x.attachments ?? []).filter((a: any) => !shown.has(a.url)).map((a: any) => `(file: ${a.filename})`)])
  return [text, ...extra].filter(Boolean).join('\n').trim().slice(0, 4000)
}

/** Loads them one after the other. What's too large or gone is left out. */
export async function loadMedia(list: Media[], uploads: Pick<ReturnType<typeof files>, 'bring'>, o: { user: number; conversation: number | null; role?: 'saved' }, load: typeof fetch = fetch) {
  const got: { id: string; type: string; media: Media }[] = []
  for (const media of list) try {
    if (!OURS.test(media.url)) continue
    const res = await load(media.url, { redirect: 'error', signal: AbortSignal.timeout(90_000), headers: { 'User-Agent': 'DiscordBot (VoidSync, 1.0)' } })
    if (!res.ok || !res.body) { await res.body?.cancel(); continue }
    const file = await uploads.bring(res.body, { ...o, w: media.w, h: media.h, name: media.name.replace(/^SPOILER_/, '') })
    if (file) got.push({ ...file, media })
  } catch { /* the message still comes, without this one */ }
  return got
}
/** Who here linked this Discord account. */
export const linkedUser = (db: DB, discordId: unknown) => db.prepare('SELECT * FROM users WHERE discord_id = ?').get(String(discordId)) as any
