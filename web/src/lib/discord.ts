/** Going to Discord to link it, and taking over the picture from there. */
import { api } from './api.ts'

const KEY = 'voidsync-discord-picture'
/** Remembered while the browser is away at Discord. */
export function wantPicture(on: boolean) { try { if (on) sessionStorage.setItem(KEY, '1'); else sessionStorage.removeItem(KEY) } catch { /* storage is blocked */ } }
export const pictureWaits = () => { try { return sessionStorage.getItem(KEY) === '1' } catch { return false } }
/** Whether it was asked for. Only says so once. */
export function pictureWanted() { try { const on = sessionStorage.getItem(KEY) === '1'; wantPicture(false); return on } catch { return false } }

export async function linkDiscord(picture: boolean) {
  const { url } = await api<{ url: string }>('POST', '/discord/link')
  wantPicture(picture)
  location.href = url
}
export async function discordPicture(): Promise<File> {
  const res = await fetch('/api/discord/avatar').catch(() => { throw new Error('Can’t reach VoidSync right now.') })
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Couldn’t get your Discord picture. Try again.')
  const b = await res.blob()
  return new File([b], 'discord', { type: b.type })
}
