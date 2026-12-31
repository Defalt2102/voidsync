/** Which copy of a picture is enough for the room it gets. Text only, so it can be tested. */
/** `side` is the longer side it's drawn at, in the pixels of the screen. Sites hand out sizes of their own, and one a bit too small still looks sharp. */
export function fit(url: string, side: number): string {
  const [, from, at, hash] = url.match(/^(https:\/\/cdn\.donmai\.us)\/720x720\/(\w\w\/\w\w)\/(\w{32})\.\w+$/) ?? []
  if (from) for (const n of [180, 360]) if (side <= n * 1.12) return `${from}/${n}x${n}/${at}/${hash}.jpg`
  const pin = url.match(/^(https:\/\/i\.pinimg\.com)\/564x\/(.+)$/)
  if (pin && side <= 236 * 1.12) return `${pin[1]}/236x/${pin[2]}`
  // Uploads, see server/previews.ts.
  if (/^\/api\/files\/[0-9a-f]{32}$/.test(url)) for (const n of [240, 640, 1280]) if (side <= n * 1.12) return `${url}/small/${n}`
  return url
}
/** Where the picture as it was posted may be, going by the address of its site's reduced copy. Only the ending isn't in there. */
export function originals(url: string): string[] {
  const at = (base: string, ...ends: string[]) => ends.map(e => `${base}.${e}`)
  let m = url.match(/^(https:\/\/cdn\.donmai\.us)\/sample\/(\w\w\/\w\w)\/(?:.*__)?sample-(\w{32})\.\w+$/)
  if (m) return at(`${m[1]}/original/${m[2]}/${m[3]}`, 'jpg', 'png', 'webp')
  m = url.match(/^(https:\/\/img\d\.gelbooru\.com)\/+samples\/(\w\w\/\w\w)\/sample_(\w{32})\.\w+$/)
  if (m) return at(`${m[1]}/images/${m[2]}/${m[3]}`, 'jpg', 'png', 'jpeg', 'gif', 'webp')
  m = url.match(/^(https:\/\/i\.pinimg\.com)\/\d+x\/(\w\w\/\w\w\/\w\w\/\w{32})\.\w+$/)
  if (m) return at(`${m[1]}/originals/${m[2]}`, 'jpg', 'png', 'gif', 'webp')
  m = url.match(/^(https:\/\/i\.pximg\.net)\/img-master\/img\/(\d{4}(?:\/\d\d){5}\/\d+_p\d+)_master1200\.jpg$/)
  return m ? at(`${m[1]}/img-original/img/${m[2]}`, 'jpg', 'png', 'gif') : []
}
/** How much larger things are drawn than their size in the CSS says, in steps, so that zooming doesn't load a picture again and again. */
export const stepOf = (n: number) => [0.5, 0.75, 1, 1.25, 1.5, 2, 3].find(s => n <= s + 0.01) ?? 4
