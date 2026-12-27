/** What a file is, read from how it starts. Names and what a browser claims are often wrong. */
export const HEAD = 64
/** Bigger files are sent in pieces of this size. Many servers have a proxy in front that refuses anything over 1 MB. */
export const PIECE = 900 * 1024
const at = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
export function sniff(b: Uint8Array): string | null {
  const s = at(b, 0, HEAD)
  if (s.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (s.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (/^GIF8[79]a/.test(s)) return 'image/gif'
  if (s.startsWith('RIFF')) return s.startsWith('WEBP', 8) ? 'image/webp' : s.startsWith('AVI ', 8) ? 'video/x-msvideo' : null
  if (s.startsWith('\x1a\x45\xdf\xa3')) return s.includes('matroska') ? 'video/x-matroska' : 'video/webm'
  if (s.startsWith('OggS')) return s.includes('\x80theora') ? 'video/ogg' : null
  if (s.startsWith('\x30\x26\xb2\x75\x8e\x66\xcf\x11')) return 'video/x-ms-wmv'
  if (s.startsWith('\0\0\x01\xba')) return 'video/mpeg'
  const box = s.slice(4, 8), brand = s.slice(8, 12)
  // Old QuickTime files start right away, without saying what they are.
  if (/^(moov|mdat|wide)$/.test(box)) return 'video/mp4'
  if (box !== 'ftyp') return null
  if (/^avi[fs]$/.test(brand)) return 'image/avif'
  if (/^(hei[cxms]|hev[cxms]|mif1|msf1)$/.test(brand)) return 'image/heic'
  if (/^3g/.test(brand)) return 'video/3gpp'
  // Sound, and raw pictures of cameras.
  return /^(M4[AB] |crx |jxl )$/.test(brand) ? null : 'video/mp4'
}
/** The same for sound. A video counts too, as only its sound is played. */
export function sniffSound(b: Uint8Array): string | null {
  const s = at(b, 0, HEAD)
  if (s.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return 'audio/mpeg'
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'audio/aac'
  if (s.startsWith('fLaC')) return 'audio/flac'
  if (s.startsWith('RIFF') && s.startsWith('WAVE', 8)) return 'audio/wav'
  if (s.startsWith('OggS')) return 'audio/ogg'
  if (s.startsWith('\x1a\x45\xdf\xa3')) return 'audio/webm'
  return s.startsWith('ftyp', 4) && !/^(avi[fs]|hei|hev|mif1|msf1|crx|jxl)/.test(s.slice(8, 12)) ? 'audio/mp4' : null
}
/** What people can share. HEIC isn't among it, since hardly any browser shows it. */
export const shareable = (type: string | null): type is string => !!type && type !== 'image/heic'
const ENDINGS: Record<string, string> = { jpeg: 'jpg', 'svg+xml': 'svg', 'x-matroska': 'mkv', 'x-msvideo': 'avi', 'x-ms-wmv': 'wmv', ogg: 'ogv', '3gpp': '3gp', quicktime: 'mov', mpeg: 'mpg' }
/** What a file was called, without its ending. Empty for names that say nothing, such as what a pasted picture gets. */
export function called(name: string) {
  const bare = name.replace(/\.(jpe?g|jfif|png|gif|webp|avif|bmp|svg|heic|mp4|m4v|mov|webm|mkv|avi|wmv|ogv|3gp|mpe?g|mp3|m4a|flac|wav|ogg|opus)$/i, '').replace(/[\p{Cc}\p{Cf}\\/:*?"<>|]+/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^[. ]+/, '')
  return /^(image|picture|video|unknown|blob|file)?$/i.test(bare) ? '' : [...bare].slice(0, 120).join('')
}
export const ending = (type: string) => { const t = type.split(';')[0].split('/')[1]; return t ? ENDINGS[t] ?? t : 'jpg' }

/**
 * A photo without what the camera noted, such as the place, and otherwise untouched. Only how it's turned stays,
 * and its colours. Null if it isn't built like a JPEG at all.
 */
export function cleanJpeg(b: Uint8Array): Uint8Array[] | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  const out = [b.subarray(0, 2)]
  let i = 2, turned = 0
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null
    const m = b[i + 1]
    if (m === 0xff) { i++; continue }
    if (m === 0xd9) { out.push(b.subarray(i, i + 2)); break }
    const end = i + 2 + (b[i + 2] << 8 | b[i + 3])
    if (end < i + 4) return null
    const seg = b.subarray(i, end), name = at(b, i + 4, i + 16)
    if (m === 0xe1) turned ||= orientation(seg)
    // Notes, other programs' data, and pictures hidden behind the first one go. Colour profiles stay.
    const keep = m < 0xe0 || m > 0xfe || m === 0xe0 || m === 0xee || (m === 0xe2 && name.startsWith('ICC_PROFILE'))
    if (keep) out.push(seg)
    i = end
    if (m !== 0xda) continue
    // The picture itself. In it, FF is only ever followed by 00 or a restart mark.
    const from = i
    while (i < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && b[i + 1] !== 0xff && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++
    out.push(b.subarray(from, i))
  }
  if (turned > 1) out.splice(1, 0, Uint8Array.of(0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turned, 0, 0, 0, 0, 0, 0))
  return out
}
function orientation(seg: Uint8Array): number {
  if (at(seg, 4, 8) !== 'Exif' || seg.length < 24) return 0
  const v = new DataView(seg.buffer, seg.byteOffset + 10, seg.length - 10), le = v.getUint16(0) === 0x4949
  try {
    const dir = v.getUint32(4, le), n = v.getUint16(dir, le)
    for (let i = 0; i < n; i++) if (v.getUint16(dir + 2 + i * 12, le) === 0x112) { const o = v.getUint16(dir + 10 + i * 12, le); return o <= 8 ? o : 0 }
  } catch { /* cut off */ }
  return 0
}
