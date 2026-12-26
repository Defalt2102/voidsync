import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

// Files in web/src/styles are for the whole page, so they may share names among each other.
test('no two parts style the same class by itself: all CSS ends up in one file', () => {
  const where = new Map<string, Set<string>>()
  for (const f of globSync('web/src/**/*.css')) {
    if (f.includes('/styles/')) continue
    const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/:(is|not|where|has)\([^{}]*?\)(?=[\s{,:])/g, ':x')
    for (const [, name] of css.matchAll(/(?:^|[}\n,])\s*\.([a-z][\w-]*)\s*(?=[{,])/g)) (where.get(name) ?? where.set(name, new Set()).get(name)!).add(f)
  }
  const twice = [...where].filter(([, files]) => files.size > 1).map(([name, files]) => `.${name}: ${[...files].join(', ')}`)
  assert.deepEqual(twice, [])
})

/** Parts that build on another's class on purpose, or only set what doesn't hurt. Don't add to it: start the selector with `:where(.your-part)` instead, which weighs nothing. */
const KNOWN = new Set<string>('activity acts app-mode app-rail art-video bubble cal card carried chat chat-row cheers clip-mark code compose composer cursor debut den disc dock drop-here effect emote face-btn faces fav flair-picker foot full-profile group-info guest hint-card hit joint leaving live-pip mat mentions menu messages msg narrow new-group pad-avatar pending people person pframe piece player quote radio random-pic reactions room seek send shared showcase thread tile to-chats tune tuner veiled void-menu w wall ways wr-media wr-stage x-embed x-post'.split(' '))
test('no part styles a class by itself that another part uses for something else', () => {
  const clean = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), files = globSync('web/src/**/*.css').filter(f => !f.includes('/styles/')).map(f => [f, clean(f)] as const), found = new Set<string>()
  for (const [f, css] of files) for (const [, list] of css.matchAll(/([^{}]+)\{/g)) for (const s of list.split(/,(?![^(]*\))/)) {
    const name = s.trim().match(/^\.([a-z][\w-]*)$/)?.[1]
    if (name && files.some(([g, other]) => g !== f && new RegExp(`\\.${name}(?![\\w-])`).test(other))) found.add(name)
  }
  assert.deepEqual([...found].filter(n => !KNOWN.has(n)), [])
})
