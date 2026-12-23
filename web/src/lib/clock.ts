/** How far the server's clock is ahead of this computer's. What happens for everyone at once goes by the server's. */
import { get } from './api.ts'

/** Answers arrive late, never early, so the largest of the last few is closest. */
const ahead: number[] = []
export const heardNow = (now: number) => { ahead.push(now - Date.now()); if (ahead.length > 12) ahead.shift() }
export const serverNow = () => Date.now() + (ahead.length ? Math.max(...ahead) : 0)
let asked: Promise<void> | null = null
/** For what doesn't hear from the server by itself. */
export const askClock = () => (asked ??= (async () => { for (let i = 0; i < 3; i++) heardNow((await get<{ now: number }>('/clock')).now) })().catch(() => { asked = null }))
