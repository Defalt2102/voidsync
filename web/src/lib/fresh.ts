/**
 * Parts of VoidSync load when they're first needed. After an update of the server, a page that was open all along
 * asks for files that no longer exist. It then moves on to the new version by itself. Saving the board happens on the way out.
 */
export class NotLoaded extends Error {}

const KEY = 'voidsync-renewed'
async function outdated() {
  const mine = document.querySelector<HTMLScriptElement>('script[type=module][src*="/assets/"]')?.getAttribute('src')
  const page = await fetch('/', { cache: 'no-store', signal: AbortSignal.timeout(8000) }).then(r => (r.ok ? r.text() : ''), () => '')
  return !!mine && page.includes('/assets/') && !page.includes(mine)
}
/** Never twice in a row, should something in between hold on to the old page. */
function again() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch { return false }
  location.reload()
  return true
}
/** Loads a part. Gives a shaky connection another chance. */
export async function part<T>(file: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await file() } catch {
      if (await outdated() && again()) return new Promise<never>(() => {})
      if (i === 2) throw new NotLoaded('This part of VoidSync couldn’t be loaded.')
      await new Promise(r => setTimeout(r, 1000 * (i + 1)))
    }
  }
}
