/** What Discord's real page looks like and what it can do in Electron, without an account. Run with `electron rift/test/probe.mjs`. */
import { appendFileSync } from 'node:fs'
import { app, BrowserWindow, desktopCapturer, session } from 'electron'
const say = (k, v) => { const line = `PROBE ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`; console.log(line); if (process.env.PROBE) appendFileSync(process.env.PROBE, `${line}\n`) }
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.userAgentFallback = app.userAgentFallback.replace(/ (Electron|voidsync[\w-]*)\/\S+/gi, '')
void app.whenReady().then(async () => {
const s = session.fromPartition('probe')
s.setPermissionRequestHandler((_c, what, ok, d) => { say('asks', [what, d.mediaTypes, d.requestingUrl]); ok(true) }); s.setPermissionCheckHandler(() => true)
let sound = 'loopback'
s.setDisplayMediaRequestHandler((_r, ok) => void desktopCapturer.getSources({ types: ['screen'] }).then(([video]) => ok({ video, audio: sound })))
const w = new BrowserWindow({ width: 1280, height: 800, webPreferences: { session: s, sandbox: true } }), c = w.webContents
c.on('did-navigate', (_e, u, code) => say('went to', `${code} ${u}`))
await c.loadURL('https://discord.com/app').catch(e => say('load', e.message))
await new Promise(r => setTimeout(r, 12000))
const run = (name, f) => c.executeJavaScript(`(${f})()`, true).then(v => say(name, v), e => say(name, `FAILED ${e.message}`))
await run('page', () => ({ url: location.href, title: document.title, agent: navigator.userAgent, text: document.body.innerText.slice(0, 300), inputs: [...document.querySelectorAll('input')].map(i => i.name) }))
await run('microphone', async () => { const m = await navigator.mediaDevices.getUserMedia({ audio: true }); return m.getTracks().map(t => [t.kind, t.readyState, t.label]) })
await run('camera', async () => { const m = await navigator.mediaDevices.getUserMedia({ video: true }); return m.getTracks().map(t => [t.kind, t.readyState, t.label]) })
await run('screen', async () => { const m = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }); return m.getTracks().map(t => [t.kind, t.readyState, t.label]) })
sound = 'no-such-thing'
await run('screen with a made-up sound', async () => { const m = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }); return m.getTracks().map(t => [t.kind, t.readyState, t.label]) })
sound = 'loopbackWithoutChrome'
await run('screen without own sound', async () => { const m = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }); await new Promise(r => setTimeout(r, 1000)); return m.getTracks().map(t => [t.kind, t.readyState, t.muted, t.label]) })
await run('voice', () => ({ peer: typeof RTCPeerConnection, script: typeof RTCRtpScriptTransform, streams: 'createEncodedStreams' in RTCRtpSender.prototype, wasm: typeof WebAssembly, audio: RTCRtpSender.getCapabilities('audio').codecs.map(x => x.mimeType), video: [...new Set(RTCRtpSender.getCapabilities('video').codecs.map(x => x.mimeType))], isolated: crossOriginIsolated }))
await run('notifications', async () => { const p = Notification.permission; return new Promise(d => { const n = new Notification('Probe', { body: 'from Discord’s page' }); n.onshow = () => d([p, 'shown']); n.onerror = () => d([p, 'error']); setTimeout(() => d([p, 'nothing']), 4000) }) })
await run('connection', () => new Promise(async done => { const a = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }), found = new Set(); a.onicecandidate = e => { if (e.candidate) found.add(e.candidate.type); else done([...found]) }; a.createDataChannel('x'); await a.setLocalDescription(); setTimeout(() => done([...found, 'late']), 8000) }))
// Its stylesheets are public. Only the rules for the server list matter.
await run('policy', async () => { const r = await fetch('/app'); return (r.headers.get('content-security-policy') ?? 'none').slice(0, 1500) })
await run('styles', async () => {
  const css = (await Promise.all([...document.querySelectorAll('link[rel=stylesheet]')].map(l => fetch(l.href).then(r => r.text(), () => '')))).join('\n'), js = [...document.scripts].map(x => x.src).filter(Boolean)
  const all = css.match(/[^{}]+\{[^{}]*\}/g) ?? []
  return { size: css.length, js: js.length, rules: all.filter(r => /itemsContainer|guilds_|\.tree_|guild-list|guildbar|guild-bar|\.scroller_ef3116|sidebarList_|\.panels_|\.bar_c38106/.test(r)).map(r => r.replace(/\s+/g, ' ').slice(0, 400)).slice(0, 90) }
})
await run('server list', async () => { const found = []; for (const x of [...document.scripts].map(x => x.src).filter(Boolean)) { const t = await fetch(x).then(r => r.text(), () => ''); for (const m of t.matchAll(/guildsnav/g)) found.push(t.slice(Math.max(0, m.index - 500), m.index + 700)) } return found.slice(0, 6) })
app.exit()
})
