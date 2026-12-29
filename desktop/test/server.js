/** A VoidSync server for tests, with a GitHub of its own: whatever installer lies in the folder RELEASE, next to its update.json, is the newest one. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { createApp } from '../../server/app.ts'

const { PORT, DATA_DIR, RELEASE } = process.env
const github = createServer((req, res) => {
  const asset = req.url.match(/assets\/([12])$/)?.[1], linux = process.env.OF === 'rift-linux', card = join(RELEASE, 'update.json')
  if (!existsSync(card)) return void res.end('[]')
  const exe = readdirSync(RELEASE).find(f => f.endsWith(linux ? '.AppImage' : '.exe'))
  if (asset) return void res.end(readFileSync(asset === '1' ? card : join(RELEASE, exe)))
  res.end(JSON.stringify([{ tag_name: `${linux ? 'rift' : process.env.OF ?? 'desktop'}-v${JSON.parse(readFileSync(card, 'utf8')).version}`, draft: false, assets: [{ id: 1, name: linux ? 'update-linux.json' : 'update.json', state: 'uploaded' }, { id: 2, name: exe, state: 'uploaded' }] }]))
})
github.listen(0, '127.0.0.1', () => {
  const { server, db, program } = createApp({ dbPath: join(DATA_DIR, 'voidsync.db'), githubApi: `http://127.0.0.1:${github.address().port}`, demo: true })
  db.prepare("INSERT OR REPLACE INTO settings VALUES ('github', 'for the test')").run()
  server.listen(Number(PORT))
  // The server read its settings before there was one. An admin does this in the panel.
  if (process.env.AGAIN) setInterval(() => void program.check(), 1000)
  else { console.log('Start it again'); process.exit() }
})
