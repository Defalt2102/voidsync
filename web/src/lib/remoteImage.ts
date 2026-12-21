/**
 * Danbooru's image host sits behind Cloudflare, which turns some browsers
 * away. Those load the image through our own server instead.
 */
import { useState } from 'react'

const CDN = 'https://cdn.donmai.us/'
const viaServer = (url: string) => `/api/danbooru/image?u=${encodeURIComponent(url)}`
/** Once a browser was refused, later images skip the direct attempt. */
let refused = false

export const imageUrl = (url: string) => (refused && url.startsWith(CDN) ? viaServer(url) : url)

export function useRemoteImage(url: string) {
  const [state, set] = useState(() => ({ url, src: imageUrl(url), failed: false }))
  const now = state.url === url ? state : { url, src: imageUrl(url), failed: false }
  const onError = () => {
    if (!url.startsWith(CDN) || now.src !== url) return set({ ...now, failed: true })
    refused = true
    set({ url, src: viaServer(url), failed: false })
  }
  return { src: now.src, failed: now.failed, onError }
}
