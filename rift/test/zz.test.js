import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'
import { pause } from '../../desktop/test/drive.js'
import { setUp, shot } from './rift.test.js'
test('click', { timeout: 80000 }, async () => {
  const { discord, button, end } = await setUp({}); try { await button.see('button'); await pause(4000)
    for (const p of [button, discord]) await p.run(() => { window.ev = []; for (const n of ['pointerdown', 'pointerup', 'contextmenu', 'pointerenter', 'click', 'mousedown']) addEventListener(n, e => window.ev.push(`${n}:${e.button}@${Math.round(e.clientX)},${Math.round(e.clientY)} scr ${e.screenX},${e.screenY}`), true) })
    const info = p => p.run(() => JSON.stringify({ sx: screenX, sy: screenY, w: innerWidth, h: innerHeight, k: devicePixelRatio, ev: window.ev.splice(0) }))
    console.log('B', await info(button)); console.log('D', await info(discord))
    const [x, y] = await button.run(() => { const r = document.querySelector('button').getBoundingClientRect(); return [(screenX + r.x + r.width / 2) * devicePixelRatio, (screenY + r.y + r.height / 2) * devicePixelRatio] })
    for (const at of [[36, 60], [36, 60], [36, 120]]) { execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'right.ps1'), ...at.map(n => String(Math.round(n)))]); await pause(1200); shot(`zz-${Math.round(at[0])}-${Date.now() % 10000}`); console.log('AT', at.join(), 'B', await info(button), 'D', await info(discord)); await pause(3500) }
  } finally { await end() } })
