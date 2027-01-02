/** Asks Windows about Discord Phoenix's window for src/phoenix.js: where it is and what it looks like. It only looks: nothing in Discord is changed or loaded into. Windows only. */
import koffi from 'koffi'
import { basename } from 'node:path'

const user = koffi.load('user32.dll'), gdi = koffi.load('gdi32.dll'), kernel = koffi.load('kernel32.dll'), dwm = koffi.load('dwmapi.dll')
const FindWindowEx = user.func('intptr __stdcall FindWindowExW(intptr parent, intptr after, void *name, void *title)')
const GetWindowText = user.func('int __stdcall GetWindowTextW(intptr h, void *text, int size)')
const GetClassName = user.func('int __stdcall GetClassNameW(intptr h, void *text, int size)')
const GetThread = user.func('uint32 __stdcall GetWindowThreadProcessId(intptr h, void *pid)')
const IsWindow = user.func('bool __stdcall IsWindow(intptr h)')
const IsVisible = user.func('bool __stdcall IsWindowVisible(intptr h)')
const IsIconic = user.func('bool __stdcall IsIconic(intptr h)')
const GetWindow = user.func('intptr __stdcall GetWindow(intptr h, uint32 which)')
const GetLong = user.func('intptr __stdcall GetWindowLongPtrW(intptr h, int which)')
const SetPos = user.func('bool __stdcall SetWindowPos(intptr h, intptr after, int x, int y, int w, int height, uint32 flags)')
const SetForeground = user.func('bool __stdcall SetForegroundWindow(intptr h)')
const GetForeground = user.func('intptr __stdcall GetForegroundWindow()')
const ShowWindow = user.func('bool __stdcall ShowWindow(intptr h, int how)')
const KeyState = user.func('int16 __stdcall GetAsyncKeyState(int key)')
const ClientRect = user.func('bool __stdcall GetClientRect(intptr h, void *rect)')
const ToScreen = user.func('bool __stdcall ClientToScreen(intptr h, void *point)')
// A point fits into one 64 bit number, which is how it's handed over.
const FromPoint = user.func('intptr __stdcall WindowFromPoint(int64 point)')
const Ancestor = user.func('intptr __stdcall GetAncestor(intptr h, uint32 which)')
const GetDC = user.func('intptr __stdcall GetDC(intptr h)')
const ReleaseDC = user.func('int __stdcall ReleaseDC(intptr h, intptr dc)')
const Print = user.func('bool __stdcall PrintWindow(intptr h, intptr dc, uint32 flags)')
const Copy = gdi.func('bool __stdcall BitBlt(intptr to, int x, int y, int w, int h, intptr from, int fromX, int fromY, uint32 how)')
const NewDC = gdi.func('intptr __stdcall CreateCompatibleDC(intptr dc)')
const NewBitmap = gdi.func('intptr __stdcall CreateCompatibleBitmap(intptr dc, int w, int h)')
const Select = gdi.func('intptr __stdcall SelectObject(intptr dc, intptr what)')
const Bits = gdi.func('int __stdcall GetDIBits(intptr dc, intptr bitmap, uint32 from, uint32 lines, void *bits, void *info, uint32 use)')
const DropDC = gdi.func('bool __stdcall DeleteDC(intptr dc)')
const Drop = gdi.func('bool __stdcall DeleteObject(intptr what)')
const Attribute = dwm.func('int32 __stdcall DwmGetWindowAttribute(intptr h, uint32 which, void *value, uint32 size)')
const OpenProcess = kernel.func('intptr __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)')
const ImageName = kernel.func('bool __stdcall QueryFullProcessImageNameW(intptr p, uint32 flags, void *name, void *size)')
const CloseHandle = kernel.func('bool __stdcall CloseHandle(intptr h)')

const PREVIOUS = 3, STAY = 0x1 | 0x2 | 0x10 | 0x200, OWNER = 4, EXSTYLE = -20, TOPMOST = 8, ON_TOP = -1, NOT_ON_TOP = -2, AS_IS = 0xcc0020, FRAME = 9, CLOAKED = 14, LIMITED = 0x1000, RESTORE = 9, ROOT = 2, INSIDE = 1, AS_SHOWN = 2
const number = (h, which) => { const b = Buffer.alloc(4); return Attribute(h, which, b, 4) === 0 ? b.readUInt32LE() : 0 }
const words = (f, h) => { const b = Buffer.alloc(512); return b.toString('utf16le', 0, f(h, b, 256) * 2) }

/** The visible edge of a window in real pixels, without its shadow. */
export function frame(h) {
  const b = Buffer.alloc(16)
  if (Attribute(h, FRAME, b, 16) !== 0) return null
  const [x, y, right, bottom] = [0, 4, 8, 12].map(i => b.readInt32LE(i))
  return { x, y, width: right - x, height: bottom - y }
}
/** What's inside a window, in real pixels: without its border, and without a title bar if Windows draws one. */
export function inner(h) {
  const r = Buffer.alloc(16), p = Buffer.alloc(8)
  if (!ClientRect(h, r) || !ToScreen(h, p)) return null
  return { x: p.readInt32LE(0), y: p.readInt32LE(4), width: r.readInt32LE(8), height: r.readInt32LE(12) }
}
const dib = (w, h) => { const info = Buffer.alloc(44); /* A negative height is one from top to bottom. */ info.writeUInt32LE(40, 0); info.writeInt32LE(w, 4); info.writeInt32LE(-h, 8); info.writeUInt16LE(1, 12); info.writeUInt16LE(32, 14); return info }
/**
 * What `parts` of it look like, also where something lies over it: for each `[pixels, width, height]` as BGRA. Null if Windows has no picture of it.
 * The program has to stop and draw its whole window for this, however small the part is. So it's one picture for all parts, and only when there's a reason.
 */
export async function pictures(h, parts) {
  const all = inner(h)
  if (!all?.width || !all.height) return null
  const of = GetDC(0), dc = NewDC(of), map = NewBitmap(of, all.width, all.height), before = Select(dc, map)
  try {
    // Not on this thread, as it waits for Discord.
    if (!await new Promise((ok, no) => Print.async(h, dc, INSIDE | AS_SHOWN, (e, r) => (e ? no(e) : ok(r))))) return null
    Select(dc, before)
    const rows = Buffer.alloc(all.width * 4 * all.height)
    if (!Bits(dc, map, 0, all.height, rows, dib(all.width, all.height), 0)) return null
    return parts.map(part => {
      const x = Math.max(0, Math.round(part.x)), y = Math.max(0, Math.round(part.y)), width = Math.min(Math.round(part.width), all.width - x), height = Math.min(Math.round(part.height), all.height - y)
      if (width < 1 || height < 1) return null
      const out = Buffer.alloc(width * 4 * height)
      for (let n = 0; n < height; n++) rows.copy(out, n * width * 4, ((y + n) * all.width + x) * 4, ((y + n) * all.width + x + width) * 4)
      for (let i = 3; i < out.length; i += 4) out[i] = 255
      return [out, width, height]
    })
  } finally { Drop(map); DropDC(dc); ReleaseDC(0, of) }
}
/** A small piece of the screen as it is, in real pixels. No program has to do anything for it, but what lies on top is in it too. */
export async function glimpse({ x, y, width, height }) {
  const of = GetDC(0), dc = NewDC(of), map = NewBitmap(of, width, height), before = Select(dc, map)
  try {
    if (!await new Promise((ok, no) => Copy.async(dc, 0, 0, width, height, of, x, y, AS_IS, (e, r) => (e ? no(e) : ok(r))))) return null
    Select(dc, before)
    const out = Buffer.alloc(width * 4 * height)
    return Bits(dc, map, 0, height, out, dib(width, height), 0) ? out : null
  } finally { Drop(map); DropDC(dc); ReleaseDC(0, of) }
}
export const inFront = () => Number(GetForeground())
/** To the front, with the keyboard. */
export const bring = h => { if (IsIconic(h)) ShowWindow(h, RESTORE); SetForeground(h) }
/** Whether a mouse button or Escape is down right now. No other key is anybody's business here. */
export const down = () => [1, 2, 0x1b].some(k => KeyState(k) < 0)
/** The window someone would click at a place on the screen. */
export const under = (x, y) => Number(Ancestor(Number(FromPoint((BigInt(Math.round(y)) << 32n) | BigInt(Math.round(x)))), ROOT))
export const exists = h => IsWindow(h)
/** On the screen: not minimised, not next to the clock, not on another desktop. */
export const shown = h => IsVisible(h) && !IsIconic(h) && !number(h, CLOAKED)
export const ownerOf = h => Number(GetWindow(h, OWNER))
/** Above all ordinary windows, or not anymore. */
export const onTop = h => !!(Number(GetLong(h, EXSTYLE)) & TOPMOST)
export const setOnTop = (h, on) => { SetPos(h, on ? ON_TOP : NOT_ON_TOP, 0, 0, 0, 0, STAY) }
/** Whether `h` lies in front of `other`. */
export function above(h, other) {
  for (let w = other, n = 0; n < 2000 && (w = Number(GetWindow(w, PREVIOUS))); n++) if (w === h) return true
  return false
}
/** Puts `h` right in front of `other`, without taking the keyboard.  */
export const putAbove = (h, other) => { SetPos(h, Number(GetWindow(other, PREVIOUS)), 0, 0, 0, 0, STAY) }

const owner = h => { const b = Buffer.alloc(4); GetThread(h, b); return b.readUInt32LE() }
function program(pid) {
  const p = OpenProcess(LIMITED, false, pid)
  if (!p) return ''
  const name = Buffer.alloc(2048), size = Buffer.alloc(4); size.writeUInt32LE(1024)
  const ok = ImageName(p, 0, name, size); CloseHandle(p)
  return ok ? basename(name.toString('utf16le', 0, size.readUInt32LE() * 2)) : ''
}
/** The main windows of all programs. */
export function list() {
  const all = []
  for (let h = 0, n = 0; n < 5000 && (h = Number(FindWindowEx(0, h, null, null))); n++) {
    if (!IsVisible(h) || ownerOf(h) || number(h, CLOAKED) || !words(GetWindowText, h)) continue
    const f = IsIconic(h) ? null : frame(h), pid = owner(h)
    all.push({ h, pid, exe: program(pid), kind: words(GetClassName, h), area: f ? f.width * f.height : 0 })
  }
  return all
}
