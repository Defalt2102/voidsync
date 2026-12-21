/** A small zip writer. Files are stored as they are, which every unpacker reads. */
const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
export const crc32 = (d: Uint8Array) => { let c = ~0; for (const b of d) c = table[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0 }

export function zip(files: { name: string; data: Uint8Array<ArrayBuffer> }[]): Blob {
  const parts: Uint8Array<ArrayBuffer>[] = [], index: Uint8Array<ArrayBuffer>[] = []
  let at = 0, size = 0
  const bytes = (n: number, fill: (v: DataView) => void) => { const b = new Uint8Array(n); fill(new DataView(b.buffer)); return b }
  for (const { name, data } of files) {
    const label = new TextEncoder().encode(name), crc = crc32(data)
    // Version, flags, method, time, date (1 Jan 2026), checksum, sizes, name length.
    const common = (v: DataView, o: number) => { v.setUint16(o, 20, true); v.setUint16(o + 8, 0x5c21, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, label.length, true) }
    const head = bytes(30, v => { v.setUint32(0, 0x04034b50, true); common(v, 4) })
    index.push(bytes(46, v => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); common(v, 6); v.setUint32(42, at, true) }), label)
    parts.push(head, label, data)
    at += head.length + label.length + data.length
    size += 46 + label.length
  }
  const end = bytes(22, v => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true) })
  return new Blob([...parts, ...index, end], { type: 'application/zip' })
}
