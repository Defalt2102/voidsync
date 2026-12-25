/** Note Delivery: thoughts written down with a key land here and wait to be dragged away. Everything else is in state/captures.ts. */
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Copy, PencilLine, Plus, StickyNote, Trash2 } from 'lucide-react'
import type { Capture } from '../../../shared/types.ts'
import { IconButton, spring } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { comboOf, unfit } from '../lib/capture/keys.ts'
import { offer } from '../lib/menu.ts'
import { copyText } from '../lib/save.ts'
import { relative, useNow } from '../lib/time.ts'
import { capture, carriedOff, carry, changeCapture, keyOf, MAX_CAPTURE, needCaptures, takeCapture, unpack, useCaptures } from '../state/captures.ts'
import { toast } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import './delivery.css'

const program = () => 'voidsyncProgram' in window
/** Shows the keys. Click it and press others. */
function KeyChip({ block, setConfig }: Pick<BlockProps, 'block' | 'setConfig'>) {
  const [asking, ask] = useState(false), key = keyOf(block)
  return (
    <button type="button" className={`key-chip ${asking ? 'asking' : ''}`} aria-label={asking ? 'Press the new keys' : key ? `Write a note with ${key}. Click to change` : 'Choose a key for writing a note'}
      onClick={() => ask(true)} onBlur={() => ask(false)}
      onKeyDown={e => {
        if (!asking || e.key === 'Tab') return
        e.preventDefault(); e.stopPropagation()
        if (e.key === 'Escape') return ask(false)
        if (e.key === 'Backspace' || e.key === 'Delete') { setConfig({ key: '' }); return ask(false) }
        const combo = comboOf(e.nativeEvent)
        if (!combo) return
        const why = unfit(combo, !program())
        if (why) return toast(why)
        setConfig({ key: combo }); ask(false)
      }}>
      {asking ? 'Press keys' : key ? key.split('+').map(k => <kbd key={k}>{k}</kbd>) : 'Set a key'}
    </button>
  )
}
export function Head({ block, setConfig }: BlockProps) {
  return <><KeyChip block={block} setConfig={setConfig} /><IconButton label="Write a note" onClick={capture}><Plus size={17} /></IconButton></>
}

function Parcel({ c, now }: { c: Capture; now: number }) {
  const [text, edit] = useState<string | null>(null), field = useRef<HTMLTextAreaElement>(null), ago = relative(c.at, now)
  useEffect(() => { const f = field.current; if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length) } }, [text === null])
  function save() {
    const t = text?.trim()
    edit(null)
    if (t && t !== c.text) void changeCapture(c, t).catch(e => toast(errorText(e)))
  }
  const copy = () => void copyText(c.text).then(() => toast('Copied.'), e => toast(errorText(e))), drop = () => takeCapture(c, 'Note deleted.')
  return (
    <motion.li layout="position" transition={spring} initial={{ opacity: 0, scale: 0.2, rotate: -14 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} exit={{ opacity: 0, scale: 0.6 }}>
      <article draggable={text === null} onDragStart={e => carry(e, c)} onDragEnd={carriedOff} onDoubleClick={() => edit(c.text)}
        onContextMenu={e => offer(e, [{ label: 'Make it a note on the board', icon: StickyNote, run: () => unpack(c) }, { label: 'Edit', icon: PencilLine, run: () => edit(c.text) }, { label: 'Copy', icon: Copy, run: copy }, { label: 'Delete note', icon: Trash2, danger: true, run: drop }])}>
        {text === null ? <p>{c.text}</p> : <textarea ref={field} value={text} maxLength={MAX_CAPTURE} rows={Math.min(8, text.split('\n').length + 1)} aria-label="Edit the note" onChange={e => edit(e.target.value)} onBlur={save}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); save() } else if (e.key === 'Escape') { e.stopPropagation(); edit(null) } }} />}
        <footer><small>{ago === 'now' ? 'Just now' : `${ago} ago`}</small>
          <IconButton label="Make it a note on the board" onClick={() => unpack(c)}><StickyNote size={14} /></IconButton>
          <IconButton label="Copy" onClick={copy}><Copy size={14} /></IconButton>
          <IconButton label="Delete note" onClick={drop}><Trash2 size={14} /></IconButton></footer>
      </article>
    </motion.li>
  )
}
export function View({ block }: BlockProps) {
  const { list, loaded } = useCaptures(), now = useNow(), key = keyOf(block)
  useEffect(needCaptures, [])
  return (
    <div className="deliveries scroll">
      <ul><AnimatePresence initial={false}>{list.map(c => <Parcel key={c.id} c={c} now={now} />)}</AnimatePresence></ul>
      {loaded && !list.length && <div className="state"><p>{key ? <>Press {key} anywhere in VoidSync and write down a thought. It lands here.</> : 'Write down a thought. It lands here.'}</p><button className="btn primary" onClick={capture}><PencilLine size={15} />Write a note</button></div>}
    </div>
  )
}
export function Settings({ block, setConfig }: BlockProps) {
  return <>
    <div className="field delivery-key"><span>Key for writing a note</span><KeyChip block={block} setConfig={setConfig} /></div>
    <p className="dim">Click it and press the new keys. Backspace turns it off. It works on every board, also while this block is somewhere else.</p>
    <p className="dim">Drag a note onto the board, into a chat or into another note, and it leaves this block. Only you see what’s waiting here.</p>
  </>
}
