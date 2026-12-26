import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { originOf } from '../server/page.ts'

test('the preview in chats: full addresses, and nothing odd from a request', () => {
  assert.equal(originOf('void.example.com', false, 'https'), 'https://void.example.com')
  assert.equal(originOf('localhost:3000', false), 'http://localhost:3000')
  assert.equal(originOf('[::1]:3000', true), 'https://[::1]:3000')
  for (const bad of [undefined, '', 'a"><script>', 'a b', 'x/y', 'user@host']) assert.equal(originOf(bad, true), '')
  const html = readFileSync('web/index.html', 'utf8'), image = html.match(/og:image" content="\{\{origin\}\}(\/[\w.-]+)\?v=\d+"/)?.[1]
  assert.ok(image && existsSync(`web/public${image}`))
})
