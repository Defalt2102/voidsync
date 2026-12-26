import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'
import { calendarAt } from '../shared/calendars.ts'

const ICS = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20260101T100000Z\r\nEND:VEVENT\r\nEND:VCALENDAR', key = 'a1'.repeat(16), good = `https://calendar.google.com/calendar/ical/me%40example.com/private-${key}/basic.ics`
const asked: { url: string; redirect?: string }[] = []
let answer = () => new Response(ICS)
const { server } = createApp({ dbPath: ':memory:', demo: true, trustProxy: true, calendarFetch: (async (url: string, o: RequestInit) => { asked.push({ url, redirect: o.redirect }); return answer() }) as any })
let base = '', cookie = ''
const ask = (url: string, c = cookie) => fetch(`${base}/ical`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: c }, body: JSON.stringify({ url }) })
before(async () => {
  await new Promise<void>(r => server.listen(0, r)); base = `http://localhost:${(server.address() as AddressInfo).port}/api`
  const r = await fetch(`${base}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'cal', password: 'correct horse' }) }); cookie = r.headers.get('set-cookie')!.split(';')[0]
})
after(() => { server.close(); server.closeAllConnections() })

test('only calendar files at Google, Apple and Outlook count', () => {
  assert.equal(calendarAt(` ${good} `)?.kind, 'gcal'); assert.deepEqual(calendarAt('webcal://p55-caldav.icloud.com/published/2/MTIzNDU2Nzg5MDEyMzQ1Njc4OTA'), { kind: 'applecal', url: 'https://p55-caldav.icloud.com/published/2/MTIzNDU2Nzg5MDEyMzQ1Njc4OTA' })
  const o = 'https://outlook.office365.com/owa/calendar/0123456789abcdef@example.com/0123456789abcdef/'; assert.deepEqual(calendarAt(`${o}calendar.html`), { kind: 'outlookcal', url: `${o}calendar.ics` })
  for (const bad of ['http://localhost/calendar.ics', 'https://calendar.google.com.evil.example/calendar/ical/a/public/basic.ics', 'https://evil.example/?https://calendar.google.com/calendar/ical/abc/public/basic.ics', 'https://calendar.google.com@evil.example/calendar/ical/abc/public/basic.ics', 'https://calendar.google.com/calendar/ical/abc/public/../../x/public/basic.ics', 'https://calendar.google.com/calendar/u/0/r', 'https://p5-caldav.icloud.com:8080/published/2/MTIzNDU2Nzg5MDEyMzQ1Njc4OTA', 'https://outlook.live.com/owa/calendar/0123456789abcdef0123/../../x/calendar.ics', `${good}?x=1`, 'file:///etc/passwd', '']) assert.equal(calendarAt(bad), null, bad)
})
test('fetching: signed in only, shared for minutes, never led elsewhere, and errors without the address', async () => {
  assert.equal((await ask(good, '')).status, 401); assert.equal((await ask('http://127.0.0.1/x.ics')).status, 400); assert.equal(asked.length, 0)
  const [a, b] = await Promise.all([ask(good), ask(good)]); assert.equal(await a.text(), ICS); assert.equal(b.status, 200); assert.equal(asked.length, 1); assert.equal(asked[0].redirect, 'manual'); assert.match(a.headers.get('content-type')!, /^text\/calendar/)
  const other = good.replace(key, 'b2'.repeat(16))
  for (const [make, status] of [[() => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }), 404], [() => new Response('<html>Sign in</html>'), 404], [() => new Response('', { status: 503 }), 502], [() => new Response('BEGIN:VCALENDAR' + 'x'.repeat(6_100_000)), 400], [() => { throw new Error('no') }, 502]] as const) {
    answer = make as any; const n: number = asked.length, r: Response = await ask(other), t = await r.text(); assert.equal(r.status, status); assert.ok(!t.includes('b2b2')); assert.equal(asked.length, n + 1)
  }
  answer = () => new Response(ICS); assert.equal((await ask(other)).status, 200)
})
