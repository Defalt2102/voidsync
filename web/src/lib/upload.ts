/** Gets files ready and sends them, with progress. */
import { drawCut, type Cut } from './crop.ts'
import { cleanJpeg, HEAD, PIECE, shareable, sniff } from '../../../shared/media.ts'
import { ApiError, clientId } from './api.ts'

/** `preview` is empty for a video this browser can't play. */
export interface Ready { blob: Blob; w: number; h: number; video: boolean; preview: string }

const canvasBlob = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('This image can’t be read.'))), type, q))
function draw(img: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, 0, 0, w, h)
  return c
}

/** Files that were pasted. Some programs only put a picture into the text they copy. */
export function filesIn(data: DataTransfer): File[] {
  const files = data.files.length ? [...data.files] : [...data.items].filter(i => i.kind === 'file').flatMap(i => i.getAsFile() ?? [])
  if (files.length || data.getData('text/plain').trim()) return files
  const [, type, code] = data.getData('text/html').match(/<img[^>]+src="data:(image\/[\w+-]+);base64,([A-Za-z0-9+/=\s]+)"/) ?? []
  try { return code ? [new File([Uint8Array.from(atob(code), c => c.charCodeAt(0))], 'picture', { type })] : [] } catch { return [] }
}

/** Some browsers mix noise into what's drawn, against tracking. A picture must not go through that. */
let honest: boolean | undefined
function canDraw() {
  if (honest !== undefined) return honest
  const c = document.createElement('canvas'), g = c.getContext('2d')!
  c.width = c.height = 16; g.fillStyle = '#3c5a78'; g.fillRect(0, 0, 16, 16)
  try { const { data } = g.getImageData(0, 0, 16, 16); honest = data.every((v, i) => v === [60, 90, 120, 255][i % 4]) } catch { honest = false }
  return honest
}
/** Shows pictures browsers can show, also ones that end too early. */
async function look(blob: Blob) {
  const img = new Image(), src = URL.createObjectURL(blob)
  img.src = src
  const ok = await img.decode().then(() => true, () => false)
  return ok && img.naturalWidth ? { img, src, w: img.naturalWidth, h: img.naturalHeight } : (URL.revokeObjectURL(src), null)
}
async function film(blob: Blob): Promise<Ready> {
  const preview = URL.createObjectURL(blob), v = document.createElement('video')
  v.preload = 'metadata'; v.muted = true
  const ok = await new Promise<boolean>(done => { v.onloadedmetadata = () => done(true); v.onerror = () => done(false); setTimeout(done, 8000, false); v.src = preview })
  const { videoWidth: w, videoHeight: h } = v
  v.removeAttribute('src')
  if (ok && w) return { blob, w, h, video: true, preview }
  URL.revokeObjectURL(preview)
  return { blob, w: 480, h: 270, video: true, preview: '' }
}

/** For cutting. A picture that ends too early is taken as far as it goes. */
export const bitmapOf = (file: File) => createImageBitmap(file).catch(async e => {
  const seen = await look(file)
  if (!seen) throw e
  try { return await createImageBitmap(seen.img) } finally { URL.revokeObjectURL(seen.src) }
})

/** BMP, SVG and others that only some browsers show, as one that all do. */
async function redrawn(file: File): Promise<File | null> {
  const svg = !/^image\//.test(file.type) && /^\s*<(\?xml|svg|!)/.test(await file.slice(0, 200).text())
  const seen = await look(svg ? new Blob([file], { type: 'image/svg+xml' }) : file)
  if (!seen) return null
  // Drawings have no size of their own to lose.
  const s = (/svg/.test(file.type) || svg ? 1600 : Math.min(MAX_SIDE, Math.max(seen.w, seen.h))) / Math.max(seen.w, seen.h)
  try { return canDraw() ? new File([await canvasBlob(draw(seen.img, Math.max(1, Math.round(seen.w * s)), Math.max(1, Math.round(seen.h * s))), 'image/png', 1)], file.name, { type: 'image/png' }) : null } catch { return null } finally { URL.revokeObjectURL(seen.src) }
}
/** For showing many at once. Null if the picture is small already, or might move. */
export async function smallCopy(r: Ready): Promise<{ blob: Blob; w: number; h: number } | null> {
  const s = 720 / Math.min(r.w, r.h * 2)
  if (s > 0.75 || r.blob.type === 'image/gif' || r.blob.size < 150_000 || !canDraw() || await moves(r.blob)) return null
  const seen = await look(r.blob)
  if (!seen) return null
  const w = Math.max(1, Math.round(r.w * s)), h = Math.max(1, Math.round(r.h * s))
  try { return { blob: await canvasBlob(draw(seen.img, w, h), 'image/webp', 0.82), w, h } } catch { return null } finally { URL.revokeObjectURL(seen.src) }
}
/** WebP, PNG and AVIF can be animations too. They say so near the start. */
export const moves = async (b: Blob) => /ANIM|acTL|ftypavis/.test(new TextDecoder('latin1').decode(await b.slice(0, 4096).arrayBuffer()))

/** No bigger than this on its longer side, and small to send. Something that moves stops doing so. */
export async function shrunk(b: Blob, most: number, type = 'image/webp', quality = 0.86): Promise<Blob> {
  const seen = canDraw() ? await look(b) : null
  if (!seen) return b
  const s = Math.min(1, most / Math.max(seen.w, seen.h))
  try { const small = await canvasBlob(draw(seen.img, Math.max(1, Math.round(seen.w * s)), Math.max(1, Math.round(seen.h * s))), type, quality); return s < 1 || small.size < b.size ? small : b } catch { return b } finally { URL.revokeObjectURL(seen.src) }
}
const MAX_SIDE = 3000
/** Measures a file. Photos lose what the camera noted, such as the place, and very big ones are made smaller. */
export async function prepare(file: File): Promise<Ready> {
  const type = sniff(new Uint8Array(await file.slice(0, HEAD).arrayBuffer()))
  if (type?.startsWith('video/')) return film(file)
  if (!shareable(type)) {
    const png = await redrawn(file)
    if (png) return prepare(png)
    throw new Error(type === 'image/heic' ? `“${file.name}” is an HEIC photo, which this browser can’t show. Save it as a JPG first.` : `“${file.name}” isn’t an image or video VoidSync can share.`)
  }
  let blob: Blob = file.type === type ? file : new Blob([file], { type })
  if (type === 'image/jpeg') { const parts = cleanJpeg(new Uint8Array(await file.arrayBuffer())); if (parts) blob = new Blob(parts as BlobPart[], { type }) }
  const seen = await look(blob)
  if (!seen) throw new Error(`“${file.name}” is damaged and can’t be read.`)
  let { w, h } = seen
  if (type === 'image/jpeg' && Math.max(w, h) > MAX_SIDE && canDraw()) {
    const s = MAX_SIDE / Math.max(w, h), small = await canvasBlob(draw(seen.img, Math.round(w * s), Math.round(h * s)), 'image/jpeg', 0.9).catch(() => null)
    if (small) { blob = small; w = Math.round(w * s); h = Math.round(h * s) }
  }
  URL.revokeObjectURL(seen.src)
  return { blob, w: Math.min(w, 20_000), h: Math.min(h, 20_000), video: false, preview: URL.createObjectURL(blob) }
}

/** Pictures in chats are PNGs, which every program takes. What moves stays as it is, and so does what would get too big. */
export async function asPng(r: Ready, max: number): Promise<Ready> {
  if (r.video || /^image\/(png|gif)$/.test(r.blob.type) || !canDraw() || await moves(r.blob)) return r
  const seen = await look(r.blob)
  if (!seen) return r
  try {
    const blob = await canvasBlob(draw(seen.img, seen.w, seen.h), 'image/png', 1)
    if (blob.size > max || blob.type !== 'image/png') return r
    URL.revokeObjectURL(r.preview)
    return { ...r, blob, preview: URL.createObjectURL(blob) }
  } catch { return r } finally { URL.revokeObjectURL(seen.src) }
}

export const MAX_AVATAR = 4_000_000
export function cutAvatar(img: ImageBitmap, cut: Cut): Promise<Blob> {
  const c = document.createElement('canvas')
  drawCut(c, img, cut, Math.round(Math.min(384, Math.max(96, Math.min(img.width, img.height) / cut.zoom))))
  return canvasBlob(c, 'image/webp', 0.9)
}

function send<T>(method: string, path: string, body: Blob | null, onProgress?: (loaded: number) => void, signal?: AbortSignal): Promise<T> {
  return new Promise((ok, no) => {
    if (signal?.aborted) return no(new ApiError(0, 'Upload cancelled.'))
    const x = new XMLHttpRequest(), stop = () => x.abort()
    x.open(method, `/api${path}`)
    x.setRequestHeader('x-client', clientId)
    if (body) x.setRequestHeader('Content-Type', body.type || 'application/octet-stream')
    x.upload.onprogress = e => onProgress?.(e.loaded)
    x.onload = () => {
      let data: any
      try { data = JSON.parse(x.responseText) } catch { data = undefined }
      if (x.status < 300) ok(data); else no(new ApiError(x.status, data?.error ?? `The upload didn’t get through to VoidSync (error ${x.status}). Try again.`))
    }
    x.onerror = () => no(new ApiError(0, 'The upload was cut off. Check your connection and try again.'))
    x.onabort = () => no(new ApiError(0, 'Upload cancelled.'))
    x.onloadend = () => signal?.removeEventListener('abort', stop)
    signal?.addEventListener('abort', stop)
    x.send(body)
  })
}
/** A few pieces at a time. One that gets lost on the way is sent again. */
async function inPieces(blob: Blob, onProgress?: (loaded: number) => void, signal?: AbortSignal) {
  const { id } = await send<{ id: string }>('POST', '/uploads', new Blob([JSON.stringify({ size: blob.size })], { type: 'application/json' }), undefined, signal), done: number[] = []
  const stop = new AbortController(), off = () => stop.abort()
  signal?.addEventListener('abort', off)
  const told = (n: number, loaded: number) => { done[n] = loaded; onProgress?.(done.reduce((a, b) => a + (b ?? 0), 0)) }
  let next = 0
  async function worker() {
    for (let n = next++; n * PIECE < blob.size; n = next++) {
      const piece = blob.slice(n * PIECE, (n + 1) * PIECE, 'application/octet-stream')
      for (let tries = 0; ; tries++) {
        try { await send('PUT', `/uploads/${id}/${n}`, piece, l => told(n, l), stop.signal); told(n, piece.size); break } catch (e) {
          const { status } = e as ApiError
          if (stop.signal.aborted || tries > 3 || (status && status < 500 && status !== 400 && status !== 408 && status !== 429)) throw e
          await new Promise(r => setTimeout(r, 500 * 2 ** tries))
        }
      }
    }
  }
  try { await Promise.all([worker(), worker(), worker()]); return id } catch (e) {
    stop.abort()
    void send('DELETE', `/uploads/${id}`, null).catch(() => { /* the server forgets it by itself */ })
    throw e
  } finally { signal?.removeEventListener('abort', off) }
}
/** Sends a file to an address that takes one. `onProgress` gets how much of it is there, from 0 to 1. */
export async function upload<T>(method: string, path: string, blob: Blob, onProgress?: (part: number) => void, signal?: AbortSignal): Promise<T> {
  const part = (loaded: number) => onProgress?.(Math.min(1, loaded / blob.size))
  if (blob.size <= PIECE) return send<T>(method, path, blob, part, signal)
  const from = await inPieces(blob, part, signal)
  return send<T>(method, `${path}${path.includes('?') ? '&' : '?'}from=${from}`, null, undefined, signal)
}
