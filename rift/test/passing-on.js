/**
 * Whether the installed Rift really becomes the next version by itself, on Windows, or as an AppImage on Linux: node test/passing-on.js <program> <folder with the next installer and its update.json> <next version>
 * What GitHub signed is checked against its real keys. Uses the program's usual folder for its settings, so only run it where that may be overwritten.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pause, start, until } from '../../desktop/test/drive.js'

const [exe, next, version] = process.argv.slice(2), here = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'desktop'), PORT = 3412, HOME = `http://localhost:${PORT}`
const dir = mkdtempSync(join(tmpdir(), 'voidsync-')), RELEASE = join(dir, 'release'), linux = process.platform === 'linux', own = join(linux ? join(homedir(), '.config') : process.env.APPDATA, 'VoidSync Rift'), file = join(own, 'voidsync.json')
for (const d of [RELEASE, join(dir, 'server'), own]) mkdirSync(d, { recursive: true })
writeFileSync(file, JSON.stringify({ home: HOME, told: true }))
const env = { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'server'), RELEASE, OF: linux ? 'rift-linux' : 'rift' }
spawnSync(process.execPath, ['test/server.js'], { cwd: here, env, stdio: 'inherit' })
const server = spawn(process.execPath, ['test/server.js'], { cwd: here, env: { ...env, AGAIN: '1' }, stdio: 'inherit' })
const ps = code => execFileSync('powershell', ['-NoProfile', '-Command', code]).toString().trim()
// An AppImage doesn't say which one it is, but it's the next one if it's the same file.
const hash = f => createHash('sha256').update(readFileSync(f)).digest('hex'), END = linux ? '.AppImage' : '.exe'
const installed = () => (linux ? (hash(exe) === hash(join(next, readdirSync(next).find(f => f.endsWith(END)))) ? version : 'The old one') : ps(`(Get-Item '${exe}').VersionInfo.ProductVersion`)), running = () => (linux ? spawnSync('pgrep', ['-x', 'voidsync-rift']).status === 0 : ps("(Get-Process 'VoidSync Rift' -ErrorAction SilentlyContinue | Measure-Object).Count") !== '0')
const end = pid => (linux ? spawnSync('pkill', ['-9', '-x', 'voidsync-rift']) : spawnSync('taskkill', pid ? ['/F', '/T', '/PID', String(pid)] : ['/F', '/IM', 'VoidSync Rift.exe'], { stdio: 'inherit' }))
const saved = () => JSON.parse(readFileSync(file, 'utf8'))
let app, failed = false
try {
  await until('the server', () => fetch(HOME))
  const before = installed()
  app = start(exe, [], 9389)
  const button = await app.page('button.html'); await button.see('button'); await pause(3000); await button.click('button')
  const page = await app.page(HOME)
  await page.see('[name=username]')
  await page.run(() => { localStorage.setItem('voidsync-welcome', 'done') })
  await page.fill('[name=username]', 'smoke'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty')
  for (const f of readdirSync(next).filter(f => f.endsWith(END))) copyFileSync(join(next, f), join(RELEASE, f))
  copyFileSync(join(next, 'update.json'), join(RELEASE, 'update.json'))
  await until('the new version is loaded', () => existsSync(join(own, 'updates', 'ready.json')), 60_000)
  await pause(3000)
  assert.equal(installed(), before); assert.equal(app.kid.exitCode, null)
  console.log(`${before} runs, ${version} is loaded and waits.`)
  // It never ends by itself, there may be a call. The next start puts the new one in place.
  end(app.kid.pid); await pause(3000)
  spawn(exe, [], { detached: true, stdio: 'ignore' }).unref()
  await until('the new one is installed and runs', () => installed().startsWith(version) && running(), 90_000)
  await until('it cleaned up', () => !readdirSync(join(own, 'updates')).length, 60_000)
  console.log(`Became ${installed()} by itself.`)
} catch (e) {
  failed = true
  console.error(e, app?.said().slice(-3000)); try { console.error(saved(), installed(), running(), readdirSync(join(own, 'updates'))) } catch { /* that much is known */ }
} finally {
  end(); server.kill()
  process.exit(failed ? 1 : 0)
}
