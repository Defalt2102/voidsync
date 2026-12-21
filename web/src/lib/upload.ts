/** Gets files ready and sends them, with progress. */
import { ApiError, clientId } from './api.ts'

export interface Ready { blob: Blob; w: number; h: number; video: boolean; preview: string }

const canvasBlob = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('This image can’t be read.'))), type, q))
function draw(img: ImageBitmap, w: number, h: number, sx = 0, sy = 0, sw = img.width, sh = img.height) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h)
  return c
}

/** Measures a file. Photos are saved anew, which drops the place they were taken from the file. */
export async function prepare(file: File): Promise<Ready> {
  if (file.type.startsWith('video/')) {
    const preview = URL.createObjectURL(file), v = document.createElement('video')
    v.preload = 'metadata'; v.muted = true
    const ok = await new Promise<boolean>(done => { v.onloadedmetadata = () => done(true); v.onerror = () => done(false); v.src = preview })
    if (!ok || !v.videoWidth) { URL.revokeObjectURL(preview); throw new Error('Your browser can’t play this video. Try an MP4.') }
    return { blob: file, w: v.videoWidth, h: v.videoHeight, video: true, preview }
  }
  const img = await createImageBitmap(file).catch(() => { throw new Error('This file isn’t an image or video VoidSync can share.') })
  let blob: Blob = file, { width: w, height: h } = img
  if (file.type === 'image/jpeg') {
    const s = Math.min(1, 3000 / Math.max(w, h))
    w = Math.round(w * s); h = Math.round(h * s)
    blob = await canvasBlob(draw(img, w, h), 'image/jpeg', 0.9)
  }
  img.close()
  return { blob, w, h, video: false, preview: URL.createObjectURL(blob) }
}

/** A square avatar, cut from the middle. Small GIFs stay as they are, so they keep moving. */
export async function prepareAvatar(file: File): Promise<Blob> {
  if (file.type === 'image/gif' && file.size < 4_000_000) return file
  const img = await createImageBitmap(file).catch(() => { throw new Error('This file isn’t an image.') })
  const side = Math.min(img.width, img.height), out = Math.min(384, side)
  return canvasBlob(draw(img, out, out, (img.width - side) / 2, (img.height - side) / 2, side, side), 'image/webp', 0.9)
}

export function upload<T>(method: string, path: string, blob: Blob, onProgress?: (part: number) => void, signal?: AbortSignal): Promise<T> {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest()
    x.open(method, `/api${path}`)
    x.setRequestHeader('x-client', clientId)
    x.setRequestHeader('Content-Type', blob.type || 'application/octet-stream')
    x.upload.onprogress = e => onProgress?.(e.loaded / e.total)
    x.onload = () => {
      let data: any
      try { data = JSON.parse(x.responseText) } catch { data = undefined }
      if (x.status < 300) ok(data); else no(new ApiError(x.status, data?.error ?? 'The upload didn’t work. Try again.'))
    }
    x.onerror = () => no(new ApiError(0, 'The upload was cut off. Check your connection and try again.'))
    x.onabort = () => no(new ApiError(0, 'Upload cancelled.'))
    signal?.addEventListener('abort', () => x.abort())
    x.send(blob)
  })
}
