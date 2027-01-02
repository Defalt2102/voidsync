/** What drawing takes, in percent of one processor core. For comparing before and after on the same computer: `MEASURE=1 SERVER=… node --test test/measure.test.js`, on Linux without a graphics card. */
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { pause, until } from '../../desktop/test/drive.js'
import { HOME, seen, setUp } from './rift.test.js'

const used = prof => Object.fromEntries(readdirSync('/proc').filter(n => /^\d+$/.test(n)).flatMap(n => { try { const c = readFileSync(`/proc/${n}/cmdline`, 'utf8').replaceAll('\0', ' '), t = readFileSync(`/proc/${n}/stat`, 'utf8').split(') ')[1].split(' '); return c.includes(prof) && !/xvfb/i.test(c) ? [[`${/--type=gpu/.test(c) ? 'drawing' : 'rest'} ${n}`, Number(t[11]) + Number(t[12])]] : [] } catch { return [] } }))
test('What it takes', { timeout: 120_000, skip: !process.env.MEASURE }, async () => {
  const { app, button, prof, end } = await setUp({ more: ['--rest=60000'] })
  const take = async (what, s = 6) => { const a = used(prof); await pause(s * 1000); const b = used(prof), all = { drawing: 0, rest: 0 }; for (const k in b) all[k.split(' ')[0]] += (b[k] - (a[k] ?? 0)) / s; console.log('TAKES', what, `drawing ${all.drawing.toFixed(1)}, rest ${all.rest.toFixed(1)}`) }
  try {
    await until('room for the button', () => button.run(() => document.body.dataset.come > 0 && innerHeight < 80)); await pause(6000); await take('only Discord', 10)
    await button.click('button'); const page = await app.page(HOME); await until('VoidSync', () => seen(page)); await page.see('[name=username]')
    await page.run(() => localStorage.setItem('voidsync-welcome', 'done'))
    await page.fill('[name=username]', 'measure'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty'); await pause(5000)
    await page.run(() => { window.here = setInterval(() => dispatchEvent(new PointerEvent('pointermove')), 500) }); await pause(500); await take('open and in use')
    await page.run(() => clearInterval(window.here)); await pause(6500); await take('open, nobody there')
    await button.click('button'); await until('closed', async () => !await seen(page)); await pause(3000); await take('closed again')
  } finally { await end() }
})
