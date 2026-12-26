/** Which copy of a picture is enough for the room it gets. Text only, so it can be tested. */
/** `side` is the longer side it's drawn at, in the pixels of the screen. Sites hand out sizes of their own, and one a bit too small still looks sharp. */
export function fit(url: string, side: number): string {
  const [, from, at, hash] = url.match(/^(https:\/\/cdn\.donmai\.us)\/720x720\/(\w\w\/\w\w)\/(\w{32})\.\w+$/) ?? []
  if (from) for (const n of [180, 360]) if (side <= n * 1.12) return `${from}/${n}x${n}/${at}/${hash}.jpg`
  // Uploads, see server/previews.ts.
  if (/^\/api\/files\/[0-9a-f]{32}$/.test(url)) for (const n of [640, 1280]) if (side <= n * 1.12) return `${url}/small/${n}`
  return url
}
/** How much larger things are drawn than their size in the CSS says, in steps, so that zooming doesn't load a picture again and again. */
export const stepOf = (n: number) => [0.5, 0.75, 1, 1.25, 1.5, 2, 3].find(s => n <= s + 0.01) ?? 4
