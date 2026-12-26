/**
 * Everything that has to hold before a release, at once, and quiet about what's fine.
 *   npm run check                      types, build, tests, browser checks
 *   npm run check -- media groups      only browser checks whose names start like this (after a build)
 *   npm run check -- --list            names them
 *   … --shots                          they keep pictures in data/checks
 *   … --no-browser                     without them, where there's no Playwright
 */
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'

const ROOT = new URL('..', import.meta.url).pathname, DIR = `${ROOT}test/browser/`, args = process.argv.slice(2), flag = (f: string) => args.includes(f), only = args.filter(a => !a.startsWith('--'))
interface Job { name: string; run: string[]; /** Lines worth showing if it fails. */ show?: RegExp; limit?: number }

const all = readdirSync(DIR).filter(f => f.endsWith('.mjs') && f !== 'lib.mjs').map(f => f.slice(0, -4))
if (flag('--list')) { for (const n of all) console.log(n.padEnd(15), readFileSync(DIR + n + '.mjs', 'utf8').match(/\/\*\* (.+) \*\//)?.[1] ?? ''); process.exit() }
const unknown = [...only.filter(o => !all.some(n => n.startsWith(o))), ...args.filter(a => a.startsWith('--') && !['--shots', '--no-browser'].includes(a))]
if (unknown.length) { console.error(`There’s no ${unknown.join(', ')}. See npm run check -- --list`); process.exit(2) }

const browser: Job[] = flag('--no-browser') ? [] : all.filter(n => !only.length || only.some(o => n.startsWith(o))).map(n => ({ name: `browser: ${n}`, run: ['node', DIR + n + '.mjs'], show: /^(FAIL|\s|Error)/, limit: 75 }))
if (browser.length) {
  try { createRequire(import.meta.url).resolve('playwright') } catch { console.error('The browser checks need Playwright: npm install -g playwright && playwright install chromium, with NODE_PATH set to "$(npm root -g)".\nWithout them: npm run check -- --no-browser'); process.exit(2) }
}
const files = readdirSync(`${ROOT}test`).filter(f => f.endsWith('.test.ts')), tests = (name: string, list: string[]): Job => ({ name, run: ['node', '--test', '--test-force-exit', '--test-reporter=tap', ...list.map(f => `test/${f}`)], show: /^\s*not ok|^\s+(error|expected|actual|location|\+|-)\b/, limit: 150 })

function start(job: Job): Promise<boolean> {
  return new Promise(done => {
    const from = Date.now(), p = spawn(job.run[0], job.run.slice(1), { cwd: ROOT, env: { ...process.env, ...(flag('--shots') && { SHOTS: '1' }) } }); let out = '', late = false
    p.stdout.on('data', d => { out += d }); p.stderr.on('data', d => { out += d }); p.on('error', e => { out += `FAIL ${e.message}\n` })
    const timer = setTimeout(() => { late = true; p.kill('SIGKILL') }, (job.limit ?? 120) * 1000)
    p.on('close', code => {
      clearTimeout(timer); const good = code === 0 && !late, lines = out.split('\n').filter(l => l.trim()), told = job.show ? lines.filter(l => job.show!.test(l)) : lines
      console.log(`${good ? '✓' : '✗'} ${job.name}  ${((Date.now() - from) / 1000).toFixed(1)} s${late ? ', stopped as it took too long' : ''}`)
      if (!good) console.log((told.length ? told : lines).slice(0, 40).map(l => '    ' + l.slice(0, 400)).join('\n'))
      done(good)
    })
  })
}
/** Several at a time, as many as the computer has room for. */
async function each(jobs: Job[], room: number) {
  const left = [...jobs]; let good = true
  await Promise.all(Array.from({ length: room }, async () => { for (let j; (j = left.shift());) good = await start(j) && good }))
  return good
}
const room = Math.min(4, Math.max(2, availableParallelism()))
let good = await each([{ name: 'types', run: ['npx', 'tsc', '--noEmit'] }, { name: 'build', run: ['npm', 'run', 'build', '--silent'] }], 2)
// Without a good build the browser would only show the old one.
if (good) good = await each([...(only.length ? [] : [tests('tests: server', files.filter(f => f.startsWith('api.'))), tests('tests: everything else', files.filter(f => !f.startsWith('api.')))]), ...browser], room)
console.log(good ? 'All good.' : 'Not good yet.')
process.exit(good ? 0 : 1)
