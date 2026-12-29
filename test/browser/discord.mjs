/** VoidSync inside Discord: signing in, the channel's watchroom, and what happens when Discord blocks a player */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ok, run } from './lib.mjs'

// Like Discord's proxy: another address with https and rules of its own, in front of VoidSync.
// The rules are those Discord sends with Watch Together, its own Activity for YouTube, as of December 2026.
const HOME = 'https://void.example', SELF = 'https://42.discordsays.com/ wss://42.discordsays.com/'
const RULES = `default-src 'self'; script-src 'self' 'unsafe-eval' blob: https://www.youtube.com; style-src 'self' 'unsafe-inline' blob:; img-src 'self' blob: data: https://cdn.discordapp.com https://i.ytimg.com; font-src 'self' data:; connect-src ${SELF} https://discord.com data: blob:; media-src 'self' blob: data:; frame-src ${SELF} https://www.youtube.com; child-src ${SELF} blob:; worker-src ${SELF} blob:`
const fake = new URL('../fakediscord.mjs', import.meta.url).pathname
await run(async ({ B, browser, shot, db }) => {
  const dir = mkdtempSync(join(tmpdir(), 'voidsync-cert-')), to = new URL(B)
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=discord', '-keyout', join(dir, 'k'), '-out', join(dir, 'c')], { stdio: 'ignore' })
  const pass = req => ({ host: to.hostname, port: to.port, path: req.url, method: req.method, headers: { ...req.headers, host: 'void.example' } })
  const proxy = https.createServer({ key: readFileSync(join(dir, 'k')), cert: readFileSync(join(dir, 'c')) }, (req, res) => {
    // Discord itself: answers the page the way its app does. The code is the name of whoever is using it.
    if (req.headers.host.startsWith('discord.com')) {
      const who = new URL(req.url, 'https://discord.com').searchParams.get('as')
      res.setHeader('content-type', 'text/html')
      return res.end(`<body style="margin:0"><iframe style="border:0;width:100vw;height:100vh" allow="autoplay; fullscreen" src="https://42.discordsays.com/?frame_id=f1&instance_id=i-1-gc-7-8&platform=desktop"></iframe><script>
        let no = ${who === 'nobody'}; opened = []
        addEventListener('message', e => { const [op, d] = e.data ?? [], say = m => e.source.postMessage([1, m], e.origin)
          if (op === 0) say({ cmd: 'DISPATCH', evt: 'READY', nonce: null, data: { v: 1, config: { api_endpoint: '//discord.com/api', environment: 'production' } } })
          if (op === 1 && d.cmd === 'AUTHORIZE') say(no ? { cmd: d.cmd, evt: 'ERROR', nonce: d.nonce, data: { code: 4000, message: 'no' } } : { cmd: d.cmd, evt: null, nonce: d.nonce, data: { code: '${who}' } })
          if (op === 1 && d.cmd === 'OPEN_EXTERNAL_LINK') { opened.push(d.args.url); say({ cmd: d.cmd, evt: null, nonce: d.nonce, data: { opened: true } }) } })
      </script>`)
    }
    if (req.headers.host !== '42.discordsays.com') { res.setHeader('content-type', 'text/html'); return res.end('a player') }
    req.pipe(http.request(pass(req), r => { res.writeHead(r.statusCode, { ...r.headers, 'content-security-policy': [r.headers['content-security-policy'], RULES].filter(Boolean) }); r.pipe(res) }))
  })
  proxy.on('upgrade', (req, socket) => { const up = http.request(pass(req)); up.on('upgrade', (r, s) => { socket.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(r.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); s.pipe(socket).pipe(s); s.on('error', () => {}); socket.on('error', () => {}) }); up.end() })
  await new Promise(r => proxy.listen(0, r))
  // Every address leads there, whatever it's called.
  const lead = http.createServer().on('connect', (_req, socket) => { const s = net.connect(proxy.address().port, '127.0.0.1', () => { socket.write('HTTP/1.1 200 OK\r\n\r\n'); s.pipe(socket).pipe(s) }); s.on('error', () => socket.destroy()); socket.on('error', () => s.destroy()) })
  await new Promise(r => lead.listen(0, '127.0.0.1', r))
  const own = await browser.browserType().launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  try {
    const errs = [], open = async (as, o = {}) => { const p = await (await own.newContext({ ignoreHTTPSErrors: true, proxy: { server: `http://127.0.0.1:${lead.address().port}` }, viewport: { width: 1200, height: 760 }, ...o })).newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push(`${as}: ${e.message}`)); await p.goto(`https://discord.com/?as=${as}`); return { p, f: p.frameLocator('iframe').first() } }
    const a = await open('wren'); await a.f.locator('text=Hi Wren').waitFor(); await shot(a.p, 'new')
    ok('nobody is made an account without asking', db().prepare('SELECT count(*) n FROM users WHERE discord_id IS NOT NULL').get().n === 0)
    await a.f.locator('text=I’m new here').click(); await a.f.locator('.link-bar').waitFor(); ok('the watchroom has the channel’s name', await a.f.locator('.room .name').inputValue() === 'movie-night on Discord')
    ok('what needs the canvas is gone', !await a.f.locator('.invite-room').isVisible() && !await a.f.locator('.focus-room').isVisible()); await shot(a.p, 'empty')
    const b = await open('milo'); await b.f.locator('text=I’m new here').click(); await b.f.locator('.link-bar').waitFor()
    await a.f.locator('text=Play the test clip').click()
    const at = x => x.f.locator('.picture video').evaluate(v => ({ t: v.currentTime, paused: v.paused, size: v.videoWidth }))
    await a.f.locator('.picture video').waitFor(); await b.f.locator('.picture video').waitFor(); await a.p.waitForTimeout(2500)
    const [x, y] = await Promise.all([at(a), at(b)]); ok('the clip runs for both', x.size > 0 && y.size > 0 && !x.paused && !y.paused && x.t > 1, { x, y }); ok('at the same spot', Math.abs(x.t - y.t) < .5, { x, y })
    await shot(a.p, 'clip'); await a.f.locator('.picture video').click(); await b.p.waitForTimeout(800); ok('pausing it pauses it for the other one', (await at(b)).paused)
    await a.f.locator('.link-bar label input').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ'); await a.f.locator('.link-bar .primary').click(); await a.f.locator('.picture iframe[src^="https://www.youtube.com/embed/"]').waitFor(); await a.p.waitForTimeout(700); ok('YouTube’s player loads from where Discord allows it', !await a.f.locator('.ind-note').count() && a.p.frames().some(f => f.url().startsWith('https://www.youtube.com/embed/')))
    await a.f.locator('.link-bar label input').fill('https://vimeo.com/76979871'); await a.f.locator('.link-bar .primary').click(); await a.f.locator('.ind-note').waitFor(); ok('says so when Discord blocks a player', true); await a.p.waitForTimeout(500); await shot(a.p, 'blocked')
    await a.f.locator('.ind-note button').click(); await a.p.waitForFunction(() => opened.length); ok('and opens VoidSync in the browser', await a.p.evaluate(() => opened[0]) === HOME)
    await a.p.reload(); await a.f.locator('.link-bar').waitFor(); ok('comes straight back in', !await a.f.locator('text=I’m new here').count())
    const c = await open('nobody', { viewport: { width: 390, height: 760 } }); await c.f.locator('text=You need to allow').waitFor(); ok('says what to do after a no', await c.f.locator('text=Try again').isVisible())
    await b.p.setViewportSize({ width: 390, height: 760 }); await b.p.waitForTimeout(500); await shot(b.p, 'phone'); ok('fits on a phone', await b.f.locator('.link-bar').evaluate(e => e.getBoundingClientRect().right <= innerWidth && innerWidth === 390))
    ok('no errors inside Discord', !errs.length, errs)
  } finally { await own.close(); proxy.close(); proxy.closeAllConnections(); lead.close() }
}, { DEMO: '1', DISCORD_CLIENT_ID: '42', DISCORD_CLIENT_SECRET: 'x', DISCORD_BOT_TOKEN: 'x', PUBLIC_URL: HOME, NODE_OPTIONS: `--import=${fake}` })
