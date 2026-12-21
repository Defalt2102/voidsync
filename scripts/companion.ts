/** Packs the browser extension into dist/companion.zip, which the profile panel offers for download. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'

const from = join(import.meta.dirname, '../extension')
const parts: Buffer[] = [], index: Buffer[] = []
let at = 0
const names = readdirSync(from).sort()
for (const file of names) {
  const name = Buffer.from(`voidsync-companion/${file}`), data = readFileSync(join(from, file))
  // Stored uncompressed: version, flags, method, time, date (1 Jan 2026), checksum, sizes, name length, extra length.
  const head = Buffer.alloc(26)
  head.writeUInt16LE(20, 0); head.writeUInt16LE(0x5c21, 8); head.writeUInt32LE(crc32(data), 10)
  head.writeUInt32LE(data.length, 14); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(name.length, 22)
  const local = Buffer.concat([Buffer.from('PK\x03\x04'), head, name, data])
  const tail = Buffer.alloc(14)
  tail.writeUInt32LE(at, 10)
  index.push(Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), head, tail, name]))
  parts.push(local)
  at += local.length
}
const directory = Buffer.concat(index), end = Buffer.alloc(22)
end.write('PK\x05\x06', 0, 'latin1')
end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10)
end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(at, 16)
writeFileSync(join(import.meta.dirname, '../dist/companion.zip'), Buffer.concat([...parts, directory, end]))
