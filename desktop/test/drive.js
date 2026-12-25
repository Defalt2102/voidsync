/** Drives the running program from outside, for tests: through the debugging port, as test tools for browsers pretend that every window is in front. */
import { spawn } from 'node:child_process'

export const pause = ms => new Promise(r => setTimeout(r, ms))
export async function until(what, check, ms = 15_000) {
  const end = Date.now() + ms
  for (let last; ; await pause(150)) {
    try { const v = await check(); if (v) return v } catch (e) { last = e }
    if (Date.now() > end) throw new Error(`Waited in vain: ${what}${last ? ` (${last.message})` : ''}`)
  }
}
/** One page of the program. */
async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map()
  let n = 0
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('No connection')) })
  ws.onmessage = m => { const d = JSON.parse(m.data), w = waiting.get(d.id); if (w) { waiting.delete(d.id); d.error ? w.no(new Error(d.error.message)) : w.ok(d.result) } }
  const send = (method, params = {}) => new Promise((ok, no) => { const id = ++n; waiting.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (waiting.delete(id)) no(new Error(`${method} took too long`)) }, 20_000).unref() })
  const run = async (f, ...args) => {
    const r = await send('Runtime.evaluate', { expression: typeof f === 'string' ? f : `(${f})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  return {
    send, run, close: () => ws.close(),
    see: css => until(css, () => run(c => !!document.querySelector(c), css)),
    /** Types the way React notices. */
    fill: (css, text) => run((c, t) => { const i = document.querySelector(c); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(i), 'value').set.call(i, t); i.dispatchEvent(new Event('input', { bubbles: true })) }, css, text),
    click: css => run(c => { document.querySelector(c).click() }, css),
    api: (method, path, body) => run((m, p, b) => fetch(`/api${p}`, { method: m, headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) }).then(r => r.text()).then(t => (t ? JSON.parse(t) : null)), method, path, body),
    picture: async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
  }
}
export function start(file, args, port, env = {}) {
  const kid = spawn(file, [...args, `--remote-debugging-port=${port}`], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } })
  let said = ''
  for (const s of [kid.stdout, kid.stderr]) s.on('data', d => { said += d })
  const targets = async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter(t => t.type === 'page')
  /** The ids of its processes of one kind, such as `GPU` or `renderer`. */
  const processes = async type => {
    const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(), all = await connect({ webSocketDebuggerUrl })
    try { return (await all.send('SystemInfo.getProcessInfo')).processInfo.filter(p => p.type === type).map(p => p.id) } finally { all.close() }
  }
  return {
    kid, targets, processes, said: () => said,
    page: match => until(`a page with ${match}`, async () => { const t = (await targets()).find(t => t.url.includes(match)), p = t && await connect(t); /* A window that was only just made can't answer yet. */ try { await p?.run('1') } catch (e) { p.close(); throw e } return p }, 30_000),
    /** Asks it to quit, as ending it at once on Windows would lose what isn't on the disk yet, such as a new sign-in. */
    stop: async () => {
      if (kid.exitCode !== null) return
      const gone = new Promise(done => kid.on('exit', () => done(true)))
      try { const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(), all = await connect({ webSocketDebuggerUrl }); all.send('Browser.close').catch(() => {}) } catch { /* not that far yet */ }
      if (await Promise.race([gone, pause(8000)])) return
      kid.kill('SIGKILL'); await gone
    },
  }
}
