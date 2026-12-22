/** Makes an account an admin: npm run admin -- NAME. Only someone who can run commands on the server can do this, never the website. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { openDb } from './db.ts'

const args = process.argv.slice(2), off = args.includes('--remove'), name = args.find(a => !a.startsWith('--'))?.replace(/^@/, '')
const path = join(process.env.DATA_DIR ?? './data', 'voidsync.db')
const stop = (text: string): never => { console.error(text); process.exit(1) }
if (!existsSync(path)) stop(`There’s no VoidSync database at ${path}. Run this in the server’s folder, with the same DATA_DIR.`)
const db = openDb(path)
if (!name) {
  const all = (db.prepare('SELECT username FROM users WHERE admin = 1').all() as any[]).map(r => r.username)
  stop(`Admins: ${all.join(', ') || 'none'}\nAdd one:    npm run admin -- NAME\nRemove one: npm run admin -- NAME --remove`)
}
const row = db.prepare(`UPDATE users SET admin = ?${off ? '' : ', locked = 0'} WHERE username = ? RETURNING username`).get(off ? 0 : 1, name!) as any
if (!row) stop(`Nobody here is called ${name}. Use the username, not the display name.`)
console.log(off ? `${row.username} is no longer an admin.` : `${row.username} is now an admin. The shield at the top of VoidSync opens the admin panel.`)
