/** Packs the companion for this VoidSync, so it connects here by itself once it's installed. */
import { forFirefox } from '../../../shared/companion.ts'
import { save } from './save.ts'
import { zip } from './zip.ts'

export const FIREFOX_FILE = 'voidsync-companion.xpi'
export async function downloadCompanion() {
  const file = async (name: string) => {
    const res = await fetch(`/companion/${name}`)
    if (!res.ok) throw new Error('The companion couldn’t be downloaded. Try again.')
    return new Uint8Array(await res.arrayBuffer())
  }
  const read = (d: Uint8Array) => JSON.parse(new TextDecoder().decode(d)), write = (v: unknown) => new TextEncoder().encode(JSON.stringify(v, null, 2))
  const names: string[] = read(await file('index.json'))
  const files = await Promise.all(names.map(async name => ({ name, data: await file(name) })))
  const manifest = files.find(f => f.name === 'manifest.json')!, m = read(manifest.data)
  // Allowed from the start, so nobody has to find the companion's button first.
  m.host_permissions.push(`${location.protocol}//${location.hostname}/*`, 'https://*/*')
  m.optional_host_permissions = ['http://*/*']
  const firefox = browser() === 'Firefox'
  manifest.data = write(firefox ? forFirefox(m) : m)
  save(zip([...files, { name: 'home.json', data: write({ origin: location.origin }) }]), firefox ? FIREFOX_FILE : 'voidsync-companion.zip')
}

export type Browser = 'Chrome' | 'Edge' | 'Brave' | 'Opera' | 'Firefox'
/** Null where the companion can't run, such as on phones and in Safari. */
export function browser(): Browser | null {
  const ua = navigator.userAgent
  if (isPhone()) return null
  if (Number(ua.match(/Firefox\/(\d+)/)?.[1]) >= 128) return 'Firefox'
  if (!/Chrome\//.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua))) return null
  return /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : 'brave' in navigator ? 'Brave' : 'Chrome'
}
export const isPhone = () => /Android|iPhone|iPad|Mobile/.test(navigator.userAgent)
