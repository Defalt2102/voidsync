import assert from 'node:assert/strict'
import test from 'node:test'
import { choose, places, SPOT, spotAt, BUTTON } from '../src/choose.js'

const w = (exe, title = 'Friends - Discord', area = 100) => ({ h: 1, exe, title, area })
test('finds Discord, and Phoenix before the old one', () => {
  assert.equal(choose([w('chrome.exe', 'Discord Phoenix - Chrome')]), null)
  assert.equal(choose([w('VoidSync for Phoenix.exe', 'VoidSync'), w('DiscordSetup.exe')]), null)
  assert.equal(choose([w('Discord.exe', 'Discord', 900), w('DiscordPhoenix.exe', 'x', 5)]).exe, 'DiscordPhoenix.exe')
  assert.equal(choose([w('Discord.exe', 'Updater', 5), w('Discord.exe', 'Friends', 900)]).title, 'Friends')
  assert.equal(choose([w('Discord.exe'), w('Else.exe')], 'else.exe').exe, 'Else.exe')
  assert.equal(choose([w('Discord.exe')], 'else.exe'), null)
})
test('the view lies inside the window on the right, and the button in the title bar', () => {
  const f = { x: 100, y: 50, width: 1200, height: 800 }, { panel, button } = places(f, 380)
  assert.equal(panel.width, 380); assert.equal(panel.x + panel.width, 1299); assert.equal(panel.y, 86); assert.equal(panel.y + panel.height, 849)
  assert.ok(button.y >= f.y && button.y + BUTTON <= panel.y); assert.equal(f.x + f.width - button.x - BUTTON, SPOT.x)
  assert.equal(places(f, 5000).panel.width, 1000)
  assert.equal(places({ ...f, width: 420 }, 380).panel.width, 300)
})
test('a button that was moved stays at its corner', () => {
  const f = { x: 100, y: 50, width: 1200, height: 800 }, spot = spotAt(f, { x: 130, y: 800 })
  assert.deepEqual(places(f, 380, spot).button, { x: 115, y: 785, width: BUTTON, height: BUTTON })
  assert.deepEqual(places({ x: 0, y: 0, width: 900, height: 600 }, 380, spot).button, { x: 15, y: 535, width: BUTTON, height: BUTTON })
  assert.equal(places(f, 380, spotAt(f, { x: 5000, y: -9 })).button.x, 1270)
})
