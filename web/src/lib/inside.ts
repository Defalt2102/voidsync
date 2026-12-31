/** Keeps people in VoidSync: links open in the viewer, and in a small window of their own only where a site can't be shown here. */
import { useUI, type View } from '../state/ui.ts'
import { useCompanion } from './companion.ts'
import { parseVideo } from './video.ts'

export const show = (view: View) => useUI.setState({ viewer: view })
export function openWindow(url: string) {
  const w = Math.min(1100, screen.availWidth - 80), h = Math.min(860, screen.availHeight - 80)
  window.open(url, '_blank', `popup,noreferrer,width=${w},height=${h},left=${Math.round((screen.availWidth - w) / 2)},top=${Math.round((screen.availHeight - h) / 2)}`)
}

/** Sites that only work as their own page. */
const APPS = /(^|\.)(x|twitter|pixiv|pinterest|discord|reddit|youtube|twitch|gelbooru|danbooru\.donmai)\.(com|net|us)$/
export function openInside(address: string, about: { title?: string; source?: string } = {}) {
  const u = new URL(address, location.href)
  if (!/^https?:$/.test(u.protocol)) return
  const video = parseVideo(u.href, true)
  if (video) return show({ kind: 'video', video, url: u.href })
  const tweet = /^(www\.)?(x|twitter)\.com$/.test(u.hostname) && u.pathname.match(/\/status\/(\d+)/)?.[1]
  if (tweet) return show({ kind: 'tweet', id: tweet, url: u.href })
  if (u.origin === location.origin || /\.(jpe?g|png|gif|webp|avif)$/i.test(u.pathname)) return show({ kind: 'image', src: u.href, url: u.href, title: '' })
  if (APPS.test(u.hostname) || u.protocol !== 'https:' || !useCompanion.getState().version) return openWindow(u.href)
  show({ kind: 'article', url: u.href, ...about })
}

/** Every link meant for a new tab comes through here. Ctrl, Shift and middle clicks still do what they always do. */
document.addEventListener('click', e => {
  if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[target=_blank]')
  if (!a) return
  e.preventDefault()
  openInside(a.href)
})
