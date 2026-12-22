/** What's been answered so far, by answer. Folds out beside the block, on a phone it's tabs that filter the guesses. */
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight } from 'lucide-react'
import type { Game, Guess } from '../../../../shared/types.ts'
import { called } from '../../state/social.ts'

const TABS = [['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No']] as const
export type Shown = 'all' | (typeof TABS)[number][0]
/** For phones, where nothing fits beside the block. */
export const Filter = ({ it, shown, onShow }: { it: Game; shown: Shown; onShow: (s: Shown) => void }) => (
  <div className="answer-tabs" role="group" aria-label="Which guesses to show">{([['all', 'All'], ...TABS] as const).map(([k, l]) =>
    <button key={k} type="button" className={k} aria-pressed={shown === k} onClick={() => onShow(k)}>{l} <b>{it.guesses.filter(g => (k === 'all' ? g.text && !g.hint && !g.trait && !g.ask : g.answer === k)).length}</b></button>)}</div>
)
export function Overview({ it }: { it: Game }) {
  const here = useRef<HTMLElement>(null), [block, setBlock] = useState<HTMLElement | null>(null), [open, setOpen] = useState(false), [left, setLeft] = useState(false), [tab, setTab] = useState<Guess['answer']>('yes')
  // The block itself cuts off whatever sticks out of it, its frame doesn't.
  useLayoutEffect(() => setBlock(here.current!.closest<HTMLElement>('.block')), [])
  const of = (a: Guess['answer']) => it.guesses.filter(g => g.answer === a), shown = of(tab)
  function toggle() {
    const r = block!.getBoundingClientRect(), room = 260 * (r.width / block!.offsetWidth)
    if (!open) setLeft(r.right + room > innerWidth && r.left > innerWidth - r.right)
    setOpen(!open)
  }
  return <>
    <i ref={here} hidden />
    {block && createPortal(
      <aside className={`overview ${open ? 'open' : ''} ${left ? 'left' : ''}`} aria-label="Answers so far">
        <button type="button" className="fold" aria-expanded={open} aria-label={open ? 'Hide the answers' : 'Show the answers so far'} title={open ? 'Hide the answers' : 'Answers so far'} onClick={toggle}><ChevronRight size={15} /></button>
        <div className="sheet-out" inert={!open}>
          <div role="tablist" aria-label="Answers">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" className={k} aria-selected={tab === k} onClick={() => setTab(k)}>{l} <b>{of(k).length}</b></button>)}</div>
          <ul className="scroll" role="tabpanel" key={tab!}>{shown.map(g => { const u = it.members.find(m => m.id === g.by); return <li key={g.id}>{g.text}{u && <small>{called(u)}</small>}</li> })}
            {!shown.length && <li className="dim">{tab === 'partly' ? 'Nothing was partly right yet.' : `No question was answered with ${tab} yet.`}</li>}</ul>
        </div>
      </aside>, block)}
  </>
}
