/** The order of lists of people. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { User } from '../shared/types.ts'
import { inOrder } from '../web/src/lib/crowd.ts'

test('online, busy, away, offline, and by name within', () => {
  const p = (displayName: string, mode: User['mode'], online = true) => ({ displayName, mode, online }) as User & { online: boolean }
  const all = [p('Gone', 'on', false), p('Zoe', 'on'), p('Away', 'away'), p('Busy', 'dnd'), p('Ada', 'on'), p('Asleep', 'dnd', false)]
  assert.deepEqual(inOrder(all, u => u.online).map(u => u.displayName), ['Ada', 'Zoe', 'Busy', 'Away', 'Asleep', 'Gone'])
})
