/** Asks Windows where Discord's window is, see src/beside.js. It only looks: nothing in Discord is changed, read or loaded into. Loaded once someone uses it. */
import koffi from 'koffi'
import { basename } from 'node:path'

const user = koffi.load('user32.dll'), kernel = koffi.load('kernel32.dll'), dwm = koffi.load('dwmapi.dll')
const FindWindowEx = user.func('intptr __stdcall FindWindowExW(intptr parent, intptr after, void *name, void *title)')
const GetWindowText = user.func('int __stdcall GetWindowTextW(intptr h, void *text, int size)')
const GetClassName = user.func('int __stdcall GetClassNameW(intptr h, void *text, int size)')
const GetThread = user.func('uint32 __stdcall GetWindowThreadProcessId(intptr h, void *pid)')
const IsWindow = user.func('bool __stdcall IsWindow(intptr h)')
const IsVisible = user.func('bool __stdcall IsWindowVisible(intptr h)')
const IsIconic = user.func('bool __stdcall IsIconic(intptr h)')
const GetWindow = user.func('intptr __stdcall GetWindow(intptr h, uint32 which)')
const SetLong = user.func('intptr __stdcall SetWindowLongPtrW(intptr h, int which, intptr value)')
const SetPos = user.func('bool __stdcall SetWindowPos(intptr h, intptr after, int x, int y, int w, int height, uint32 flags)')
const Attribute = dwm.func('int32 __stdcall DwmGetWindowAttribute(intptr h, uint32 which, void *value, uint32 size)')
const OpenProcess = kernel.func('intptr __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)')
const ImageName = kernel.func('bool __stdcall QueryFullProcessImageNameW(intptr p, uint32 flags, void *name, void *size)')
const CloseHandle = kernel.func('bool __stdcall CloseHandle(intptr h)')

const PREVIOUS = 3, STAY = 0x1 | 0x2 | 0x10 | 0x200, OWNER = 4, GWLP_HWNDPARENT = -8, FRAME = 9, CLOAKED = 14, LIMITED = 0x1000
const number = (h, which) => { const b = Buffer.alloc(4); return Attribute(h, which, b, 4) === 0 ? b.readUInt32LE() : 0 }
const words = (f, h) => { const b = Buffer.alloc(512); return b.toString('utf16le', 0, f(h, b, 256) * 2) }

/** The visible edge of a window in real pixels, without its shadow. */
export function frame(h) {
  const b = Buffer.alloc(16)
  if (Attribute(h, FRAME, b, 16) !== 0) return null
  const [x, y, right, bottom] = [0, 4, 8, 12].map(i => b.readInt32LE(i))
  return { x, y, width: right - x, height: bottom - y }
}
export const exists = h => IsWindow(h)
/** On the screen: not minimised, not next to the clock, not on another desktop. */
export const shown = h => IsVisible(h) && !IsIconic(h) && !number(h, CLOAKED)
export const ownerOf = h => Number(GetWindow(h, OWNER))
/** Windows then keeps `h` above `owner`, and not above anything else. 0 lets it go. */
export const setOwner = (h, owner) => { SetLong(h, GWLP_HWNDPARENT, owner) }
/** Whether `h` lies in front of `other`. */
export function above(h, other) {
  for (let w = other, n = 0; n < 2000 && (w = Number(GetWindow(w, PREVIOUS))); n++) if (w === h) return true
  return false
}
/** Puts `h` right in front of `other`, without taking the keyboard. An owner alone doesn't do that for a window that just opened. */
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
/** The windows that belong to `owner`. */
export function owned(owner) {
  const all = []
  for (let h = 0, n = 0; n < 5000 && (h = Number(FindWindowEx(0, h, null, null))); n++) if (ownerOf(h) === owner) all.push(h)
  return all
}
