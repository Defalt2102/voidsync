/**
 * The clipboard shelf: what was copied lately, texts and pictures. Only looks once it was switched on, keeps everything in
 * memory and never sends any of it anywhere. A picture lies in a file only while it's dragged out, as Windows wants one.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const MOST = 20
const HEAVY = 60 * 1048576, LONG = 100_000
/** Password managers mark what nobody may keep. */
const SECRET = /ExcludeClipboardContentFromMonitorProcessing|Clipboard Viewer Ignore/i, MAYBE = /CanIncludeInClipboardHistory/i
const hash = b => createHash('sha1').update(b).digest('hex')

/** `picture(png)` gives { thumb, w, h }. `idle()` says for how many seconds nobody touched the computer. */
export function clips({ clipboard, dir, picture, idle = () => 0, changed = () => {}, every = 1200 }) {
  let list = [], timer = 0, on = false, last = '', busy = false, n = 0, wrong = ''
  rmSync(dir, { recursive: true, force: true })

  async function peek() {
    const [item] = await clipboard.read()
    if (!item) return null
    const types = item.types.join('\n')
    if (SECRET.test(types)) return { mark: 'secret' }
    const maybe = item.types.find(t => MAYBE.test(t))
    if (maybe) { const b = Buffer.from(await (await item.getType(maybe)).arrayBuffer()); if (!b.some(x => x)) return { mark: 'secret' } }
    if (item.types.includes('text/plain')) {
      const text = await clipboard.readText()
      if (text.trim()) return text.length > LONG ? { mark: 'long' } : { mark: `t${hash(text)}`, kind: 'text', text }
    }
    // Files that were copied in the Explorer bring their icon along.
    if (!item.types.includes('image/png') || item.types.includes('text/uri-list')) return null
    const png = Buffer.from(await (await item.getType('image/png')).arrayBuffer())
    return png.length ? { mark: `p${hash(png)}`, kind: 'image', png } : null
  }
  async function look(first = false) {
    if (busy || !on) return
    busy = true
    try {
      const it = await peek()
      if (!on || !it || it.mark === last) return
      last = it.mark
      // What was copied before it was switched on stays out of it.
      if (first || !it.kind) return
      const { mark, ...rest } = it, same = list.find(c => c.mark === mark)
      list = [same ?? { id: ++n, mark, ...rest, ...(rest.png && picture(rest.png)) }, ...list.filter(c => c !== same)].slice(0, MOST)
      let heavy = 0
      list = list.filter(c => !c.png || (heavy += c.png.length) <= HEAVY || c === list[0])
      changed()
    } catch (e) { /* another program holds the clipboard right now */ if (e.message !== wrong) console.error('Shelf:', wrong = e.message) } finally { busy = false }
  }
  const get = id => list.find(c => c.id === id)
  return {
    list: () => list.map(({ id, kind, text, thumb, w, h }) => ({ id, kind, text: text?.slice(0, 2000), thumb, w, h })),
    whole: id => get(id)?.text ?? '',
    look,
    turn(want) {
      if (want === on) return
      on = want
      clearInterval(timer)
      if (!on) { list = []; rmSync(dir, { recursive: true, force: true }); return changed() }
      last = ''
      void look(true)
      timer = setInterval(() => { if (idle() < 60) void look() }, every)
    },
    drop(id) { list = id ? list.filter(c => c.id !== id) : []; changed() },
    /** Back into the clipboard, without it counting as something new. */
    async copy(id, Item) {
      const c = get(id)
      if (!c) return
      if (c.kind === 'text') await clipboard.writeText(c.text)
      else await clipboard.write([new Item({ 'image/png': new Blob([c.png], { type: 'image/png' }) })])
      list = [c, ...list.filter(x => x !== c)]
      changed()
    },
    file(id) {
      const c = get(id)
      if (!c?.png) return null
      mkdirSync(dir, { recursive: true })
      const f = join(dir, `Picture ${c.id}.png`)
      writeFileSync(f, c.png)
      return f
    },
    stop() { clearInterval(timer); on = false; rmSync(dir, { recursive: true, force: true }) },
  }
}
