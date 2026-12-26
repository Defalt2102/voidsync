/** Everything that was changed, wishes in words, and reading a file back in. */
import { useRef, useState } from 'react'
import { Crosshair, Eye, EyeOff, FileUp, Trash2 } from 'lucide-react'
import { check, inWords, type Change } from '../../../shared/suite.ts'
import { IconButton } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { change, drop, edit, newChange, useSuite } from '../state/suite.ts'
import { toast } from '../state/ui.ts'
import { find } from './apply.ts'
import { usePick } from './Element.tsx'
import { one, sampleOf } from './pick.ts'

const KINDS: Record<Change['kind'], string> = { style: 'Looks', text: 'Words', knob: 'Values', var: 'Colours', block: 'Blocks', rule: 'Rules', add: 'New buttons', note: 'Wishes' }
const placeOf = (c: Change) => (c.kind === 'style' || c.kind === 'note' ? c.at : c.kind === 'add' ? c.into : c.kind === 'rule' && 'at' in c.trigger ? c.trigger.at : undefined)
export function Row({ c }: { c: Change }) {
  const [open, setOpen] = useState(false), at = placeOf(c), show = () => { const el = at && find(at)[0]; if (!el) return toast('That isn’t on the screen right now.'); el.scrollIntoView({ block: 'nearest' }); el.animate({ outline: ['3px solid #ffb56b', '3px solid #ffb56b00'], outlineOffset: ['0px', '10px'] }, { duration: 900 }) }
  return <li className={c.off ? 'off' : ''}><button type="button" className="ds-what" aria-expanded={open} onClick={() => setOpen(!open)}>{inWords(c)}{c.note && <small>{c.note}</small>}</button>
    {at && <IconButton label="Show me" onClick={show}><Crosshair size={14} /></IconButton>}{c.kind !== 'note' && <IconButton label={c.off ? 'Turn it on' : 'Turn it off'} onClick={() => change(c.id, { off: !c.off || undefined })}>{c.off ? <EyeOff size={14} /> : <Eye size={14} />}</IconButton>}<IconButton label="Delete it" onClick={() => drop(c.id)}><Trash2 size={14} /></IconButton>
    {open && <textarea rows={2} maxLength={500} placeholder="Anything to add about it?" aria-label="A remark" defaultValue={c.note} onChange={e => change(c.id, { note: e.target.value || undefined }, `note${c.id}`)} />}</li>
}
export function Changes() {
  const changes = useSuite(s => s.changes), [wish, setWish] = useState(''), picked = usePick.getState().el, [at, setAt] = useState<HTMLElement | null>(picked?.isConnected ? picked : null), file = useRef<HTMLInputElement>(null), [sure, setSure] = useState(false)
  const add = () => { edit(l => [...l, { id: newChange(), kind: 'note', text: wish.trim(), ...(at && { at: one(at), sample: sampleOf(at) }) }]); setWish(''); setAt(null) }
  const read = async (f: File) => { try { const { file, dropped } = check(JSON.parse(await f.text())), have = new Set(file.changes.map(c => c.id)); edit(l => [...l.filter(c => !have.has(c.id)), ...file.changes]); toast(`${file.changes.length} changes are in.${dropped ? ` ${dropped} weren’t understood.` : ''}`) } catch (e) { toast(e instanceof SyntaxError ? 'That isn’t a file from the dev suite.' : errorText(e)) } }
  return <>
    <label className="ds-field"><span>What can’t be done here? Write it down, it goes into the file</span><textarea rows={3} maxLength={4000} placeholder="This list should also show…" value={wish} onChange={e => setWish(e.target.value)} /></label>
    <div className="ds-row"><button type="button" className="btn" onClick={() => usePick.setState({ picking: setAt })}><Crosshair size={15} />{at ? sampleOf(at).tag.slice(0, 26) : 'It’s about…'}</button><button type="button" className="btn primary" disabled={!wish.trim()} onClick={add}>Add the wish</button></div>
    {(Object.keys(KINDS) as Change['kind'][]).map(k => { const list = changes.filter(c => c.kind === k); return list.length > 0 && <section key={k}><h3>{KINDS[k]}</h3><ul className="ds-list">{list.map(c => <Row key={c.id} c={c} />)}</ul></section> })}
    {!changes.length && <p className="dim">Nothing changed yet. Everything you do shows up here, and can be taken back one by one.</p>}
    <input ref={file} type="file" accept=".json,application/json" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f) }} />
    <div className="ds-row"><button type="button" className="btn" onClick={() => file.current!.click()}><FileUp size={15} />Open a file</button>{changes.length > 0 && <button type="button" className={`btn ${sure ? 'danger' : ''}`} onBlur={() => setSure(false)} onClick={() => { if (sure) edit(() => []); setSure(!sure) }}><Trash2 size={15} />{sure ? 'Delete all of them' : 'Start over'}</button>}</div>
    <p className="dim">Something broke and you can’t get here? Open VoidSync with <code>/?dev=off</code> at the end of the address.</p>
  </>
}
