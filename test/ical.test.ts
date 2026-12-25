import assert from 'node:assert/strict'
import { test } from 'node:test'
import { happenings, readCalendar } from '../web/src/lib/ical.ts'

const cal = (...events: string[]) => readCalendar(`BEGIN:VCALENDAR\r\nX-WR-CALNAME:Work\\, mostly\r\nBEGIN:VTIMEZONE\r\nTZID:Europe/Berlin\r\nBEGIN:STANDARD\r\nDTSTART:19701025T030000\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n${events.map(e => `BEGIN:VEVENT\r\n${e.trim().split('\n').map(l => l.trim()).join('\r\n')}\r\nEND:VEVENT\r\n`).join('')}END:VCALENDAR\r\n`)
const at = (s: string) => Date.parse(s), list = (c: ReturnType<typeof cal>, from: string, to: string) => happenings(c, at(from), at(to)).map(h => new Date(h.start).toISOString().slice(0, 16))
const Y = ['2026-01-01T00:00Z', '2027-01-01T00:00Z'] as const

test('one event, with folded lines, escapes and an alarm of its own', () => {
  const c = cal('UID:a\nDTSTART;TZID=Europe/Berlin:20260703T190000\nDTEND;TZID=Europe/Berlin:20260703T203000\nSUMMARY:Dinner\\, late\nLOCATION:Main St\nBEGIN:VALARM\nDESCRIPTION:no\nTRIGGER:-PT10M\nEND:VALARM')
  const [h] = happenings(c, at(Y[0]), at(Y[1]))
  assert.deepEqual([c.name, h.title, h.place, h.about, new Date(h.start).toISOString(), h.end - h.start], ['Work, mostly', 'Dinner, late', 'Main St', '', '2026-07-03T17:00:00.000Z', 90 * 60_000])
  assert.equal(readCalendar('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20260101T100000Z\r\nSUMMARY:Lo\r\n ng\r\nEND:VEVENT\r\nEND:VCALENDAR').entries[0].title, 'Long')
  assert.throws(() => readCalendar('<html>'), /calendar/)
})
test('nine o’clock stays nine o’clock when the clocks change', () => {
  const c = cal('UID:a\nDTSTART;TZID=Europe/Berlin:20260323T090000\nDURATION:PT1H\nRRULE:FREQ=WEEKLY;COUNT=2')
  assert.deepEqual(list(c, ...Y), ['2026-03-23T08:00', '2026-03-30T07:00'])
  // Outlook's name for the same zone.
  assert.deepEqual(list(cal('UID:a\nDTSTART;TZID=W. Europe Standard Time:20260701T090000\nDTEND;TZID=W. Europe Standard Time:20260701T100000'), ...Y), ['2026-07-01T07:00'])
  assert.deepEqual(list(cal('UID:a\nDTSTART;TZID="Pacific Standard Time":20260701T090000'), ...Y), ['2026-07-01T16:00'])
})
test('repeats', () => {
  const r = (start: string, rule: string, from: string = Y[0], to: string = Y[1]) => list(cal(`UID:a\nDTSTART:${start}Z\nRRULE:${rule}`), from, to).map(s => s.slice(5, 10))
  assert.deepEqual(r('20260105T100000', 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5'), ['01-05', '01-07', '01-12', '01-14', '01-19'])
  assert.deepEqual(r('20260105T100000', 'FREQ=WEEKLY;INTERVAL=2;UNTIL=20260202T100000Z'), ['01-05', '01-19', '02-02'])
  assert.deepEqual(r('20260113T100000', 'FREQ=MONTHLY;BYDAY=2TU;COUNT=3'), ['01-13', '02-10', '03-10'])
  assert.deepEqual(r('20260130T100000', 'FREQ=MONTHLY;BYDAY=-1FR;COUNT=3'), ['01-30', '02-27', '03-27'])
  assert.deepEqual(r('20260131T100000', 'FREQ=MONTHLY;COUNT=3'), ['01-31', '03-31', '05-31'])
  assert.deepEqual(r('20260130T100000', 'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=2'), ['01-30', '02-27'])
  assert.deepEqual(r('20260131T100000', 'FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3'), ['01-31', '02-28', '03-31'])
  assert.deepEqual(r('19900704T100000', 'FREQ=YEARLY'), ['07-04']); assert.deepEqual(r('20201126T100000', 'FREQ=YEARLY;BYMONTH=11;BYDAY=4TH'), ['11-26'])
  assert.deepEqual(r('20260102T100000', 'FREQ=DAILY;INTERVAL=3;COUNT=3'), ['01-02', '01-05', '01-08'])
  // Long ago, and still quick.
  assert.deepEqual(r('20000101T100000', 'FREQ=DAILY', '2026-06-01T00:00Z', '2026-06-03T00:00Z'), ['06-01', '06-02'])
  assert.deepEqual(r('20000103T100000', 'FREQ=WEEKLY', '2026-06-01T00:00Z', '2026-06-09T00:00Z'), ['06-01', '06-08'])
  assert.deepEqual(r('20000115T100000', 'FREQ=MONTHLY', '2026-06-01T00:00Z', '2026-08-01T00:00Z'), ['06-15', '07-15'])
})
test('left out, moved and cancelled ones', () => {
  const base = 'UID:a\nDTSTART;TZID=Europe/Berlin:20260105T100000\nDTEND;TZID=Europe/Berlin:20260105T110000\nSUMMARY:Class\nRRULE:FREQ=WEEKLY;COUNT=4\nEXDATE;TZID=Europe/Berlin:20260112T100000'
  const c = cal(base, 'UID:a\nRECURRENCE-ID;TZID=Europe/Berlin:20260119T100000\nDTSTART;TZID=Europe/Berlin:20260120T150000\nDTEND;TZID=Europe/Berlin:20260120T160000\nSUMMARY:Class moved', 'UID:a\nRECURRENCE-ID;TZID=Europe/Berlin:20260126T100000\nDTSTART;TZID=Europe/Berlin:20260126T100000\nSTATUS:CANCELLED')
  assert.deepEqual(happenings(c, at(Y[0]), at(Y[1])).map(h => [new Date(h.start).toISOString().slice(0, 16), h.title]), [['2026-01-05T09:00', 'Class'], ['2026-01-20T14:00', 'Class moved']])
})
test('whole days', () => {
  const c = cal('UID:a\nDTSTART;VALUE=DATE:20260803\nDTEND;VALUE=DATE:20260806\nSUMMARY:Trip'), [h] = happenings(c, at(Y[0]), at(Y[1]))
  assert.ok(h.allDay); assert.equal(new Date(h.start).getDate(), 3); assert.equal(new Date(h.end).getDate(), 6); assert.equal(new Date(h.start).getHours(), 0)
  assert.equal(happenings(c, new Date(2026, 7, 5).getTime(), new Date(2026, 7, 6).getTime()).length, 1); assert.equal(happenings(c, new Date(2026, 7, 6).getTime(), new Date(2026, 7, 7).getTime()).length, 0)
})
