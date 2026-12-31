/**
 * What to stream, chosen from pictures inside the window: over Discord it looks like Discord, over VoidSync like VoidSync. Discord's web version can't ask by itself, as
 * there's no browser around it that would. Discord also gets what its own program has: a webcam as the picture, and another sound device beside the voice. Both are
 * played by a hidden page of the program, which is then what's shared (pages/play.html). Discord's page learns nothing of any of this.
 */
import { BrowserWindow, desktopCapturer, session, systemPreferences, WebContentsView } from 'electron'
import { join } from 'node:path'

const LARGE = { width: 720, height: 640 }
/** `here` is the program's folder, `kept` what was chosen last time, `keep` remembers it. `sound` is how the PC's sound is taken, or empty where that can't be done. `warn` tells people when a device didn't work. */
export function sharing({ here, kept, keep, sound, warn, trace }) {
  const safe = { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: join(here, 'src', 'share.cjs') }, media = name => {
    // Sessions of their own: these pages may use microphones and webcams, the others of the program may not. And apart from each other, or the solid one makes the other solid too.
    const s = session.fromPartition(name), mine = url => String(url).startsWith('file:')
    s.setPermissionRequestHandler((_c, what, done, d) => done(['media', 'display-capture'].includes(what) && mine(d.requestingUrl)))
    s.setPermissionCheckHandler((_c, what, origin) => what === 'media' && mine(origin))
    return s
  }
  let now = null, known = []
  async function list(own) {
    const all = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 400, height: 225 }, fetchWindowIcons: true })
    known = all.filter(x => x.id !== own && (x.id.startsWith('screen:') || (x.name && !x.thumbnail.isEmpty()))).map(x => ({ id: x.id, name: x.name, kind: x.id.split(':')[0], picture: x.thumbnail.toDataURL(), icon: x.appIcon && !x.appIcon.isEmpty() ? x.appIcon.resize({ width: 32 }).toDataURL() : '' }))
    return known
  }
  /** `window` is where it's shown and `area` the part of it, `look` whose it looks like. With `card` it only takes the room it needs. Resolves to what was chosen, or null. */
  function ask({ window, area, card, look, heard, tone, light, hue }) {
    now?.end(null)
    return new Promise(done => {
      media('share')
      const v = new WebContentsView({ webPreferences: { ...safe, partition: 'share' } }), c = v.webContents, discord = look === 'discord'
      const fit = () => { if (window.isDestroyed()) return; const a = area(), width = Math.min(LARGE.width, a.width - 24), height = Math.min(LARGE.height, a.height - 24); v.setBounds(card ? { x: Math.round(a.x + (a.width - width) / 2), y: Math.round(a.y + (a.height - height) / 2), width, height } : a) }
      const me = now = { c, v, end(what) { if (now !== me) return; now = null; window.off('resize', fit); if (!window.isDestroyed()) window.contentView.removeChildView(v); if (!c.isDestroyed()) c.close(); done(what) } }
      v.setBackgroundColor(card ? '#120b22' : '#00000000'); if (card) v.setBorderRadius(16)
      c.on('will-navigate', e => e.preventDefault()); c.setWindowOpenHandler(() => ({ action: 'deny' }))
      c.on('render-process-gone', () => me.end(null)); window.once('closed', () => me.end(null))
      const last = kept(), more = { heard: heard && !!sound, devices: discord && heard, cams: discord, last }
      c.ipc.handle('share:about', () => ({ look, card: !!card, tone, light, hue, ...more }))
      c.ipc.handle('share:list', () => list(window.getMediaSourceId()))
      c.ipc.on('share:done', (_e, what) => {
        if (!what) return me.end(null)
        const s = known.find(s => s.id === what.id), text = x => (typeof x === 'string' && x.length < 300 ? x : ''), cam = more.cams ? text(what.cam) : '', device = more.devices ? text(what.device) : ''
        if (!s && !cam) return
        const it = { ...(cam ? { cam } : { id: s.id, name: s.name }), sound: more.heard && what.sound === true, device: what.with === true ? device : '' }
        keep({ ...last, ...(more.heard && { sound: it.sound }), ...(more.devices && { with: !!it.device, ...(device && { device }) }) })
        me.end(it)
      })
      window.on('resize', fit); fit(); window.contentView.addChildView(v)
      c.once('did-finish-load', () => { if (!c.isDestroyed()) c.focus() })
      void c.loadFile(join(here, 'pages', 'share.html'))
    })
  }

  /** The hidden page that plays a webcam, or sound devices, for as long as someone takes it from there. */
  async function player({ cam, device, sound: too }) {
    media('play').setDisplayMediaRequestHandler((_r, answer) => void desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then(([video]) => answer({ video, audio: sound }), () => answer(null)))
    const p = new BrowserWindow({ show: false, frame: false, useContentSize: true, enableLargerThanScreen: true, width: cam ? 1280 : 320, height: cam ? 720 : 180, backgroundColor: '#000000', webPreferences: { ...safe, partition: 'play', backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } }), c = p.webContents
    c.on('will-navigate', e => e.preventDefault()); c.setWindowOpenHandler(() => ({ action: 'deny' }))
    // Only the stream hears it. Without this it would come out of the speakers here once nobody takes it anymore.
    c.setAudioMuted(true)
    await p.loadFile(join(here, 'pages', 'play.html'))
    // As if clicked, which the PC's sound needs.
    const said = await Promise.race([c.executeJavaScript(`play(${JSON.stringify({ cam, device, too })})`, true), new Promise(r => setTimeout(r, 12_000, { why: 'late' }))])
    trace('plays', JSON.stringify(said))
    let idle = 0
    const t = setInterval(() => { if (p.isDestroyed()) return clearInterval(t); idle = c.isBeingCaptured() ? 0 : idle + 1; if (idle > 3) { clearInterval(t); p.destroy() } }, 2000)
    return { frame: c.mainFrame, said, close: () => { clearInterval(t); if (!p.isDestroyed()) p.destroy() } }
  }
  /** What a page that asked gets. Null if they changed their mind. */
  async function answer(o) {
    const it = await ask(o)
    if (!it) return null
    const picture = it.id && { id: it.id, name: it.name }
    // The PC's sound alone needs no detour.
    const p = it.cam || it.device ? await player({ cam: it.cam, device: it.device, sound: it.sound && !!it.device }).catch(e => { console.error('Share:', e.message); return null }) : null
    // Windows itself can keep programs from microphones and webcams.
    const why = (what, name) => (process.platform === 'win32' && systemPreferences.getMediaAccessStatus(what) === 'denied' ? `Windows doesn’t let apps use your ${name}. You can allow it in its privacy settings.` : 'Another program may be using it, or it was unplugged.')
    if (it.device && !p?.said.device) warn(`${it.device} couldn’t be opened, so nobody hears it. ${why('microphone', 'microphones')}`)
    if (it.cam && !p?.said.cam) { warn(`${it.cam} couldn’t be opened. ${why('camera', 'webcam')}`); p?.close(); return null }
    const from = it.device && p ? p.frame : it.sound ? sound : null
    return { video: picture || p.frame, ...(from && { audio: from }) }
  }
  return { answer, close: () => now?.end(null), /** For tests. */ page: () => now?.c ?? null }
}
