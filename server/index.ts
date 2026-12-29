import { join } from 'node:path'
import { createApp } from './app.ts'

const port = Number(process.env.PORT ?? 3000)
const { server } = createApp({
  dbPath: join(process.env.DATA_DIR ?? './data', 'voidsync.db'),
  demo: process.env.DEMO === '1',
  serverFeeds: process.env.SERVER_FEEDS === '1',
  // Only for the browser checks: another Forge than the one in forge.ts.
  forge: process.env.TEST_FORGE,
  trustProxy: process.env.TRUST_PROXY === '1',
})
server.listen(port, () => console.log(`VoidSync is running at http://localhost:${port}${process.env.DEMO === '1' ? ' (demo data)' : ''}`))

// SQLite commits every write as it happens, so stopping at once loses nothing.
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit(0))
