/** What someone was typing survives a reload of this tab, once. */
import { useEffect, useRef, useState } from 'react'

export function useDraft(name: string) {
  const key = `voidsync-draft-${name}`
  const [text, setText] = useState(() => { try { const kept = sessionStorage.getItem(key); sessionStorage.removeItem(key); return kept ?? '' } catch { return '' } })
  const now = useRef(text)
  now.current = text
  useEffect(() => {
    const leave = () => { try { if (now.current.trim()) sessionStorage.setItem(key, now.current) } catch { /* private mode */ } }
    // Back from the browser's memory: it's still in the box.
    const back = () => { try { sessionStorage.removeItem(key) } catch { /* same */ } }
    addEventListener('pagehide', leave); addEventListener('pageshow', back)
    return () => { removeEventListener('pagehide', leave); removeEventListener('pageshow', back) }
  }, [key])
  return [text, setText] as const
}
