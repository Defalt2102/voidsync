/** Checks, raises the version, commits, pushes to main and waits until GitHub has published it. How to call it: docs/releasing.md. */
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { edition, next } from './edition.ts'

process.chdir(new URL('..', import.meta.url).pathname)
const stop = (why: string): never => { console.error(why); process.exit(1) }
const run = (cmd: string, ...a: string[]) => execFileSync(cmd, a, { encoding: 'utf8' }).trimEnd(), tell = (l: string) => console.log(l)
const args = process.argv.slice(2), dry = args.includes('--dry'), at = args.indexOf('--edition'), tags = at < 0 ? null : (args[at + 1] ?? '').split(',').map(t => t.trim())
const [kind, ...message] = args.filter((a, i) => a !== '--dry' && (at < 0 || (i !== at && i !== at + 1)))
if (!['patch', 'minor', 'major', 'none'].includes(kind) || !message[0]?.trim() || message.some(m => m.startsWith('--'))) stop('npm run release -- patch|minor|major|none "Commit message" ["another paragraph"] [--edition "Tag, Tag, Tag"] [--dry]')
if (tags && kind === 'none') stop('An edition needs a new version.')

if (run('git', 'branch', '--show-current') !== 'main') stop('Releases are made from main.')
run('git', 'fetch', '-q', 'origin', 'main')
if (run('git', 'rev-list', '--count', 'HEAD..origin/main') !== '0') stop('origin/main has commits this folder lacks. Pull them first: git pull --ff-only')
const changes = run('git', 'status', '--short'); if (!changes) stop('Nothing has changed.')

const FILES = ['package.json', 'package-lock.json', 'CHANGELOG.md'], before = FILES.map(f => readFileSync(f, 'utf8')), notes = before[2]
const [major, minor, patch] = (JSON.parse(before[0]).version as string).split('.').map(Number)
const version = kind === 'major' ? `${major + 1}.0.0` : kind === 'minor' ? `${major}.${minor + 1}.0` : kind === 'patch' ? `${major}.${minor}.${patch + 1}` : `${major}.${minor}.${patch}`
if (kind !== 'none' && !next(notes) && !notes.includes(`\n## ${version} (`)) stop('Say what’s new under "## Next" in CHANGELOG.md first.')
const written = tags && (() => { try { return edition(notes, version, tags, new Date()) } catch (e) { return stop((e as Error).message) } })()
tell(`${kind === 'none' ? 'No new version' : `Version ${version}`}${tags ? `, an edition with a popup` : ''}. Goes in:\n${changes}`)
if (dry) { tell('Nothing done, as asked with --dry.'); process.exit() }

const back = () => FILES.forEach((f, i) => writeFileSync(f, before[i]))
process.on('SIGINT', () => { back(); process.exit(130) })
if (kind !== 'none') run('npm', 'version', version, '--no-git-tag-version')
if (written) writeFileSync('CHANGELOG.md', written)
if (spawnSync('node', ['scripts/check.ts'], { stdio: 'inherit' }).status !== 0) { back(); stop('Nothing was committed, and the version is as it was.') }
run('git', 'add', '-A'); run('git', 'commit', '-q', ...message.flatMap(m => ['-m', m]))
const sha = run('git', 'rev-parse', 'HEAD'), wait = (s: number) => new Promise(r => setTimeout(r, s * 1000))
for (let i = 0; ; i++) {
  const p = spawnSync('git', ['push', '-u', 'origin', 'main'], { encoding: 'utf8' }); if (p.status === 0) break
  if (i === 4 || /rejected/.test(p.stderr)) stop(`Committed, but not pushed:\n${p.stderr}`)
  await wait(2 ** (i + 1))
}
tell(`Pushed ${sha.slice(0, 7)}. Waiting for GitHub …`)

const repo = run('git', 'remote', 'get-url', 'origin').match(/([^/:]+\/[^/]+?)(\.git)?$/)![1], api = (path: string, jq: string) => { const p = spawnSync('gh', ['api', `repos/${repo}${path && `/${path}`}`, '--jq', jq], { encoding: 'utf8' }); return p.status === 0 ? p.stdout.trim() : null }
if (api('', '.id') === null) { tell('Can’t ask GitHub from here (gh isn’t there or not signed in). Look at the “Actions” page of the repository.'); process.exit() }
for (let i = 0; i < 90; i++) {
  const [status, how, url] = (api(`actions/runs?head_sha=${sha}&event=push`, '.workflow_runs[0] | "\\(.status) \\(.conclusion) \\(.html_url)"') ?? '').split(' ')
  if (status === 'completed') {
    if (how !== 'success') stop(`The workflow ended with ${how}: ${url}`)
    if (kind !== 'none' && api(`releases/tags/v${version}`, '.tag_name') !== `v${version}`) stop(`The workflow is done, but there’s no release v${version}: ${url}`)
    tell(kind === 'none' ? 'Checks passed on GitHub.' : `v${version} is released.`); process.exit()
  }
  await wait(10)
}
stop('Still not done after 15 minutes. Look at the “Actions” page of the repository.')
