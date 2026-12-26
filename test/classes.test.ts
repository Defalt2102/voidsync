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
