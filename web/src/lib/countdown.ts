/** When a countdown ends next. Yearly ones, such as birthdays, start over a day after. */
import type { Countdown } from '../../../shared/types.ts'
export function nextOf({ at, yearly }: Pick<Countdown, 'at' | 'yearly'>, now = Date.now()): number | null {
  if (!at || !yearly) return at
  const d = new Date(at), [month, day] = [d.getMonth(), d.getDate()]
  const put = (year: number) => { d.setFullYear(year, month, day); if (d.getMonth() !== month) d.setFullYear(year, month + 1, 0) }
  put(Math.max(d.getFullYear(), new Date(now).getFullYear()))
  if (d.getTime() + 86_400_000 < now) put(d.getFullYear() + 1)
  return d.getTime()
}
export function parts(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return { days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60 }
}
