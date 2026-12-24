import assert from 'node:assert/strict'
import test from 'node:test'
import { findServer, guesses } from '../src/find.js'

test('addresses the way people type them', () => {
  assert.deepEqual(guesses(' dash.example.com/ '), ['https://dash.example.com', 'http://dash.example.com'])
  assert.deepEqual(guesses('192.168.1.5:3000'), ['https://192.168.1.5:3000', 'http://192.168.1.5:3000'])
  assert.deepEqual(guesses('https://dash.example.com/?go=chats'), ['https://dash.example.com'])
  for (const bad of ['', 'two words', 'file:///c:/x', 'javascript://x']) assert.deepEqual(guesses(bad), [])
})
test('only takes a VoidSync', async () => {
  const site = answers => async url => { const a = answers[url]; if (a === undefined) throw new Error('net::ERR_CONNECTION_REFUSED'); return new Response(a, { status: a ? 200 : 404 }) }
  assert.deepEqual(await findServer('a.example', site({ 'https://a.example/manifest.webmanifest': '{"name":"VoidSync"}' })), { home: 'https://a.example' })
  assert.deepEqual(await findServer('a.example:3000', site({ 'http://a.example:3000/manifest.webmanifest': '{"name":"VoidSync"}' })), { home: 'http://a.example:3000' })
  assert.deepEqual(await findServer('a.example', site({ 'https://a.example/manifest.webmanifest': '', 'https://a.example/': '<title>VoidSync</title>' })), { home: 'https://a.example' })
  assert.match((await findServer('a.example', site({ 'https://a.example/manifest.webmanifest': '', 'https://a.example/': 'Hello' }))).error, /isn’t VoidSync/)
  assert.match((await findServer('a.example', site({}))).error, /Nothing answers/)
})
