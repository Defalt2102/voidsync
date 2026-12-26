/**
 * "Send to VoidSync" in the menu of picture files in Windows: the latest chats, and "Somewhere else…". Windows reads such menus from the
 * registry, so they're written there for this user only, whenever the chats change. A click starts the program with `--send=<chat> <file>`,
 * once for each file. The uninstaller takes it all away again, see art/installer.nsh.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, isAbsolute, join } from 'node:path'

export const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.jfif': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp' }
const CLASSES = 'HKEY_CURRENT_USER\\Software\\Classes', MENU = 'VoidSync.SendTo'
const text = s => `"${s.replace(/[\0-\x1f\x7f]/g, ' ').replace(/[\\"]/g, '\\$&')}"`
/** & marks a key in menus, and an @ at the start would make Windows look for a file with the words. */
const label = s => text(s.replace(/&/g, '&&').replace(/^@/, '\u200b@'))

/** What goes into the registry. With `chats` as null, nothing of it stays. */
export function entries({ exe, args = [], chats }) {
  const lines = ['Windows Registry Editor Version 5.00', ''], key = (path, ...values) => lines.push(`[${CLASSES}\\${path}]`, ...values, '')
  // Gone first, so that no older chat is left over.
  lines.push(`[-${CLASSES}\\${MENU}]`, '')
  for (const ext of Object.keys(TYPES)) {
    const at = `SystemFileAssociations\\${ext}\\shell\\VoidSync`
    if (chats) key(at, `"MUIVerb"=${text('Send to VoidSync')}`, `"Icon"=${text(`${exe},0`)}`, `"ExtendedSubCommandsKey"=${text(MENU)}`)
    else lines.push(`[-${CLASSES}\\${at}]`, '')
  }
  const run = to => text(`${[exe, ...args].map(a => `"${a}"`).join(' ')} --send=${to} "%1"`)
  if (chats) [...chats.slice(0, 4).map(c => [c.id, c.name]), ['choose', 'Somewhere else…']].forEach(([to, name], i) => {
    // 0x20 draws a line above.
    key(`${MENU}\\shell\\${i + 1}`, `"MUIVerb"=${label(name)}`, ...(to === 'choose' && chats.length ? ['"CommandFlags"=dword:00000020'] : []))
    key(`${MENU}\\shell\\${i + 1}\\command`, `@=${run(to)}`)
  })
  return lines.join('\r\n')
}

let last = '', busy = Promise.resolve()
/** Puts it there, if it isn't there yet. */
export function write(what) {
  const now = entries(what)
  if (now === last) return busy
  last = now
  return (busy = busy.then(() => new Promise(done => {
    const dir = mkdtempSync(join(tmpdir(), 'voidsync-')), file = join(dir, 'menu.reg')
    writeFileSync(file, `\ufeff${now}`, 'utf16le')
    execFile(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe'), ['import', file], { windowsHide: true }, e => {
      if (e) { console.error('Explorer menu:', e.message); last = '' }
      rmSync(dir, { recursive: true, force: true })
      done(!e)
    })
  })))
}

/** What a start of the program was asked to send, if anything. */
export function asked(args) {
  const to = args.map(a => a.match(/^--send=(\d{1,15}|choose)$/)?.[1]).find(Boolean)
  const file = to && args.slice(1).findLast(a => !a.startsWith('--') && isAbsolute(a) && TYPES[extname(a).toLowerCase()] && existsSync(a))
  return to ? { to: to === 'choose' ? to : Number(to), file } : null
}
