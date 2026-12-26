/** `fetch` with the sign-ins of the program's own windows. Electron's own one doesn't tell where a redirect ended. */
import { net } from 'electron'

/** `dress` gets every address and may return headers for it. */
export const fetchWith = (session, dress = () => ({})) => (input, init = {}) => new Promise((done, fail) => {
  const url = String(input instanceof URL ? input.href : input)
  if (url.startsWith('data:')) return void fetch(url).then(done, fail)
  const headers = new Headers(init.headers), { signal, body } = init
  if (body instanceof URLSearchParams) headers.set('Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8')
  for (const [k, v] of Object.entries(dress(url))) headers.set(k, v)
  const req = net.request({ url, session, method: init.method ?? 'GET', redirect: 'manual', credentials: init.credentials === 'include' ? 'include' : 'omit' })
  for (const [k, v] of headers) req.setHeader(k, v)
  let last = url, hops = 0
  const stop = why => { fail(why); req.abort() }
  if (signal?.aborted) return fail(signal.reason)
  signal?.addEventListener('abort', () => stop(signal.reason), { once: true })
  req.on('redirect', (_status, _method, to) => {
    if (++hops > 10 || !/^https?:/.test(to)) return stop(new TypeError('Failed to fetch'))
    last = to
    req.followRedirect()
  })
  req.on('error', e => fail(new TypeError(`Failed to fetch (${e.message})`)))
  req.on('response', res => {
    const parts = []
    let size = 0
    res.on('data', d => { size += d.length; if (size > 40 * 1024 * 1024) stop(new TypeError('Too big')); else parts.push(d) })
    res.on('error', fail)
    res.on('aborted', () => fail(new TypeError('Failed to fetch')))
    res.on('end', () => {
      const h = new Headers()
      for (const [k, v] of Object.entries(res.headers)) if (k.toLowerCase() !== 'set-cookie') try { h.set(k, [v].flat().join(', ')) } catch { /* not a header browsers know */ }
      const answer = new Response([204, 205, 304].includes(res.statusCode) ? null : Buffer.concat(parts), { status: res.statusCode, headers: h })
      Object.defineProperty(answer, 'url', { value: last })
      done(answer)
    })
  })
  req.end(body == null ? undefined : body instanceof Uint8Array ? Buffer.from(body.buffer, body.byteOffset, body.byteLength) : String(body))
})
