import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crc32 as real } from 'node:zlib'
import { crc32, zip } from '../web/src/lib/zip.ts'

test('zip: checksums and offsets hold', async () => {
  const files = ['one', 'two, longer'].map((t, i) => ({ name: `${i}.txt`, data: new TextEncoder().encode(t) }))
  for (const f of files) assert.equal(crc32(f.data), real(f.data))
  const b = Buffer.from(await zip(files).arrayBuffer()), end = b.length - 22
  assert.equal(b.readUInt32LE(end), 0x06054b50)
  let at = b.readUInt32LE(end + 16)
  for (const f of files) {
    assert.equal(b.readUInt32LE(at), 0x02014b50)
    const local = b.readUInt32LE(at + 42), name = b.readUInt16LE(at + 28)
    assert.equal(b.subarray(local + 30 + name, local + 30 + name + b.readUInt32LE(at + 24)).toString(), new TextDecoder().decode(f.data))
    at += 46 + name
  }
  assert.equal(at, end)
})
