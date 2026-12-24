/** Finds a VoidSync server from what someone typed, such as `dash.example.com` or `192.168.1.5:3000`. */
export function guesses(text) {
  const t = String(text).trim().replace(/\/+$/, '')
  if (!t || /\s/.test(t)) return []
  const list = /^https?:\/\//i.test(t) ? [t] : /^[a-z][\w+.-]*:\/\//i.test(t) ? [] : [`https://${t}`, `http://${t}`]
  return list.flatMap(u => { try { const { origin, hostname } = new URL(u); return hostname ? [origin] : [] } catch { return [] } })
}
export async function findServer(text, fetch) {
  const list = guesses(text)
  if (!list.length) return { error: 'That doesn’t look like an address. It’s what you type into your browser to open VoidSync.' }
  let other = false, why = ''
  for (const home of list) {
    const get = path => fetch(home + path, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
    try {
      const res = await get('/manifest.webmanifest'), m = res.ok ? await res.json().catch(() => null) : null
      if (m?.name === 'VoidSync') return { home }
      // Before 1.60 there was no manifest.
      if (/<title>VoidSync<\/title>/.test(await (await get('/')).text())) return { home }
      other = true
    } catch (e) { if (/ERR_CERT/.test(e?.message)) why = 'The certificate of this address isn’t valid, so the connection wouldn’t be safe.' }
  }
  return { error: why || (other ? 'Something answers at this address, but it isn’t VoidSync.' : 'Nothing answers at this address. Is it spelled right, and is the server on?') }
}
