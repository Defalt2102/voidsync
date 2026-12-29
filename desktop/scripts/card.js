/** Writes the description of an installer, with GitHub's word that it built it (src/proof.js). Only works in GitHub's workflow: node scripts/card.js <installer> <version> <where to> [rift|rift-linux] */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { purpose } from '../src/proof.js'

const [file, version, to, of] = process.argv.slice(2), b = readFileSync(file), sha256 = createHash('sha256').update(b).digest('hex')
const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: token } = process.env
if (!url) throw new Error('This only works in GitHub’s workflow, with “id-token: write”.')
const r = await fetch(`${url}&audience=${encodeURIComponent(purpose(version, sha256, of))}`, { headers: { Authorization: `Bearer ${token}` } })
if (!r.ok) throw new Error(`GitHub answered ${r.status}`)
writeFileSync(to, JSON.stringify({ version, sha256, size: b.length, proof: (await r.json()).value }))
console.log(`Described ${version}: ${sha256}`)
