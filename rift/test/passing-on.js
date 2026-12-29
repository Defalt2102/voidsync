/**
 * Whether the installed Rift really becomes the next version by itself, on Windows: node test/passing-on.js <program> <folder with the next installer and its update.json> <next version>
 * What GitHub signed is checked against its real keys. Uses the program's usual folder for its settings, so only run it where that may be overwritten.
 */
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pause, start, until } from '../../desktop/test/drive.js'

const [exe, next, version] = process.argv.slice(2), here = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'desktop'), PORT = 3389, HOME = `http://localhost:${PORT}`
const dir = mkdtempSync(join(tmpdir(), 'voidsync-')), RELEASE = join(dir, 'release'), own = join(process.env.APPDATA, 'VoidSync Rift'), file = join(own, 'voidsync.json')
for (const d of [RELEASE, join(dir, 'server'), own]) mkdirSync(d, { recursive: true })
writeFileSync(file, JSON.stringify({ home: HOME, told: true }))
const env = { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'server'), RELEASE, OF: 'rift' }
spawnSync(process.execPath, ['test/server.js'], { cwd: here, env, stdio: 'inherit' })
const server = spawn(process.execPath, ['test/server.js'], { cwd: here, env: { ...env, AGAIN: '1' }, stdio: 'inherit' })
const ps = code => execFileSync('powershell', ['-NoProfile', '-Command', code]).toString().trim()
const installed = () => ps(`(Get-Item '${exe}').VersionInfo.ProductVersion`), running = () => ps("(Get-Process 'VoidSync Rift' -ErrorAction SilentlyContinue | Measure-Object).Count") !== '0'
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
  for (const f of readdirSync(next).filter(f => f.endsWith('.exe'))) copyFileSync(join(next, f), join(RELEASE, f))
  copyFileSync(join(next, 'update.json'), join(RELEASE, 'update.json'))
  await until('the new version is loaded', () => existsSync(join(own, 'updates', 'ready.json')), 60_000)
  await pause(3000)
  assert.equal(installed(), before); assert.equal(app.kid.exitCode, null)
  console.log(`${before} runs, ${version} is loaded and waits.`)
  // It never ends by itself, there may be a call. The next start puts the new one in place.
  spawnSync('taskkill', ['/F', '/T', '/PID', String(app.kid.pid)], { stdio: 'inherit' }); await pause(3000)
  spawn(exe, [], { detached: true, stdio: 'ignore' }).unref()
  await until('the new one is installed and runs', () => installed().startsWith(version) && running(), 90_000)
  await until('it cleaned up', () => !readdirSync(join(own, 'updates')).length, 60_000)
  console.log(`Became ${installed()} by itself.`)
} catch (e) {
  failed = true
  console.error(e, app?.said().slice(-3000)); try { console.error(saved(), installed(), running(), readdirSync(join(own, 'updates'))) } catch { /* that much is known */ }
} finally {
  spawnSync('taskkill', ['/F', '/IM', 'VoidSync Rift.exe']); server.kill()
  process.exit(failed ? 1 : 0)
}
