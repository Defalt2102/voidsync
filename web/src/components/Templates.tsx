/** Picking a template for a board, and making one out of the board that's shown. */
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Copy, Forward, Trash2, X } from 'lucide-react'
import type { Block, Template } from '../../../shared/types.ts'
import { blockOrder } from '../blocks/meta.ts'
import { registry } from '../blocks/registry.ts'
import { api, errorText } from '../lib/api.ts'
import { openMenu, shareItem } from '../lib/menu.ts'
import { useOverlay } from '../lib/overlay.ts'
import { READY } from '../lib/ready.ts'
import { copyText } from '../lib/save.ts'
import { allBoards, useBoard } from '../state/board.ts'
import { applyTemplate, findTemplate, keepTemplate, loadTemplates, saveTemplate, useTemplates } from '../state/templates.ts'
import { toast, useUI } from '../state/ui.ts'
import { IconButton, Toggle } from './ui.tsx'
import './templates.css'

/** The layout in small. */
function Preview({ blocks }: { blocks: Block[] }) {
  const x = Math.min(...blocks.map(b => b.x)), y = Math.min(...blocks.map(b => b.y)), w = Math.max(...blocks.map(b => b.x + b.w)) - x, h = Math.max(...blocks.map(b => b.y + b.h)) - y
  return (
    <div className="mini"><div style={{ aspectRatio: `${w} / ${h}`, width: `min(100cqw, ${w / h * 100}cqh)` }}>
      {[...blocks].sort((a, b) => Number(b.type === 'group') - Number(a.type === 'group')).map(b => { const Icon = registry[b.type]?.icon; return <i key={b.id} className={b.type === 'group' ? 'area' : ''} style={{ left: `${(b.x - x) / w * 100}%`, top: `${(b.y - y) / h * 100}%`, width: `${b.w / w * 100}%`, height: `${b.h / h * 100}%`, '--n': blockOrder.indexOf(b.type) } as any}>{b.type !== 'group' && Icon && <Icon size={14} />}</i> })}
    </div></div>
  )
}
const count = (n: number) => `${n} block${n === 1 ? '' : 's'}`

function Gallery({ onDone }: { onDone: () => void }) {
  const mine = useTemplates(s => s.mine), here = useBoard(s => Object.values(s.blocks).filter(b => !b.config.pin).length), title = allBoards().find(b => b.id === useBoard.getState().board)?.name ?? ''
  const [name, setName] = useState(title.slice(0, 30)), [notes, setNotes] = useState(false), [code, setCode] = useState(''), [found, setFound] = useState<Template | null>(null), [error, setError] = useState(''), [sure, setSure] = useState<number | null>(null)
  useEffect(() => { loadTemplates().catch(e => setError(errorText(e))) }, [])
  const attempt = (job: Promise<unknown>) => job.catch(e => setError(errorText(e)))
  const use = (t: Pick<Template, 'name' | 'blocks'>) => { if (applyTemplate(t)) onDone() }
  const save = (e: FormEvent) => { e.preventDefault(); setError(''); void attempt(saveTemplate(name.trim(), notes).then(t => toast(`Saved. The code of ${t.name} is ${t.code}.`))) }
  const look = (e: FormEvent) => { e.preventDefault(); setError(''); void attempt(findTemplate(code).then(setFound)) }
  const say = (t: Template) => `Board template “${t.name}”. Open Templates in VoidSync and enter the code ${t.code}`
  return (
    <div className="gallery">
      <header><h2>Templates</h2><IconButton label="Close" onClick={onDone}><X size={20} /></IconButton></header>
      <div className="scroll">
        <p className="dim">{here ? 'A template opens as a new board. This one stays as it is.' : 'A template fills this board.'}</p>
        <ul>{READY.map(t => <li key={t.name}><button type="button" className="ready" onClick={() => use(t)}><Preview blocks={t.blocks} /><b>{t.name}</b><small>{t.about}</small></button></li>)}</ul>
        {mine.length > 0 && <><h3>Yours</h3><ul>{mine.map(t => (
          <li key={t.id}><button type="button" className="ready" onClick={() => use(t)}><Preview blocks={t.blocks} /><b>{t.name}</b><small>{count(t.blocks.length)}</small></button>
            {sure === t.id ? <div className="row"><button type="button" className="btn danger" onClick={() => { setSure(null); void attempt(api('DELETE', `/templates/${t.id}`)) }}>Delete</button><button type="button" className="btn" onClick={() => setSure(null)}>Keep</button></div>
              : <div className="row"><button type="button" className="btn ghost code" title="Copy the code. Whoever enters it gets a copy" onClick={() => copyText(t.code).then(() => toast('Code copied.'), e => toast(errorText(e)))}>{t.code}<Copy size={13} /></button>
                <IconButton label="Send to a chat" onClick={e => { const it = shareItem({ body: say(t) }); if (it?.more) openMenu(e.currentTarget, it.more); else toast('There’s no chat to send it to yet.') }}><Forward size={15} /></IconButton><IconButton label="Delete template" onClick={() => setSure(t.id)}><Trash2 size={15} /></IconButton></div>}</li>))}</ul></>}
        {found && <><h3>From {found.by}</h3><ul><li><button type="button" className="ready" onClick={() => use(found)}><Preview blocks={found.blocks} /><b>{found.name}</b><small>{count(found.blocks.length)}</small></button>
          <div className="row"><button type="button" className="btn primary" onClick={() => use(found)}>Use it</button><button type="button" className="btn" onClick={() => void attempt(keepTemplate(found).then(() => { setFound(null); setCode(''); toast('It’s with your templates now.') }))}>Keep it</button></div></li></ul></>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="forms">
          <form className="field" onSubmit={look}><label className="label" htmlFor="template-code">Use a friend’s code</label>
            <div className="row"><input id="template-code" className="code" value={code} maxLength={12} placeholder="ABCD-2345" autoComplete="off" spellCheck={false} onChange={e => setCode(e.target.value.toUpperCase())} /><button className="btn" disabled={code.replace(/[^A-Z0-9]/g, '').length !== 8}>Look</button></div></form>
          {here > 0 && <form className="field" onSubmit={save}><label className="label" htmlFor="template-name">Save this board as a template</label>
            <div className="row"><input id="template-name" value={name} maxLength={30} placeholder="Name" onChange={e => setName(e.target.value)} /><button className="btn primary" disabled={!name.trim()}>Save</button></div>
            <Toggle label="With the text in notes" on={notes} onChange={setNotes} />
            <small>It keeps the layout, tags, channels and names of blocks. Chats, checklists, rooms and other things of yours stay out.</small></form>}
        </div>
      </div>
    </div>
  )
}
export function Templates() {
  const open = useUI(s => s.templates), dialog = useRef<HTMLDialogElement>(null), close = () => useUI.setState({ templates: false })
  useOverlay(dialog, open, close)
  return <dialog ref={dialog} className="templates" aria-label="Templates" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>{open && <Gallery onDone={close} />}</dialog>
}
