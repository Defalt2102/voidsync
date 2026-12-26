/** Suggestions for VoidSync itself. They end up in a file on the server. */
import { useEffect, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bug, Lightbulb, Send, Trash2, Wrench } from 'lucide-react'
import { IconButton, Segmented, spring } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { relative, useNow } from '../lib/time.ts'
import { offered } from '../state/board.ts'
import { KINDS, loadSuggestions, STATES, suggest, takeBack, useSuggestions } from '../state/suggestions.ts'
import { toast } from '../state/ui.ts'
import { meta } from './meta.ts'
import './suggest.css'

const ICONS = { idea: Lightbulb, change: Wrench, bug: Bug }, HINTS = { idea: 'What should VoidSync be able to do?', change: 'What should work differently, and how?', bug: 'What did you do, and what happened then?' }
type Kind = keyof typeof KINDS
export function View() {
  const mine = useSuggestions(s => s.mine), now = useNow(), [kind, setKind] = useState<Kind>('idea'), [about, setAbout] = useState(''), [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(0)
  useEffect(() => { loadSuggestions('mine').catch(() => {}) }, [])
  async function send(e: FormEvent) {
    e.preventDefault()
    if (busy || text.trim().length < 3) return
    setBusy(true); setError('')
    try { await suggest({ kind, about, text: text.trim() }); setText(''); setAbout(''); setSent(n => n + 1) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <div className="suggesting scroll">
      <form onSubmit={e => void send(e)}>
        <Segmented<Kind> label="What is it" value={kind} onChange={setKind} options={(['idea', 'change', 'bug'] as const).map(k => [k, k === 'idea' ? 'Idea' : k === 'change' ? 'Improve' : 'Broken'])} />
        <select aria-label="What it’s about" value={about} onChange={e => setAbout(e.target.value)}><option value="">About VoidSync as a whole</option>{offered().map(t => <option key={t} value={meta[t].name}>{meta[t].name}</option>)}</select>
        <textarea value={text} maxLength={4000} rows={5} placeholder={HINTS[kind]} aria-label="Your suggestion" onChange={e => { setText(e.target.value); setError('') }} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(e) }} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy || text.trim().length < 3}><Send size={15} />Send</button>
        <AnimatePresence>{sent > 0 && !text && <motion.p key={sent} className="thanks" role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}>Thank you! It’s written down.</motion.p>}</AnimatePresence>
      </form>
      {!!mine?.length && <section><h3>Yours</h3><AnimatePresence initial={false}>{mine.map(s => { const Icon = ICONS[s.kind]; return (
        <motion.article key={s.id} layout transition={spring} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}><Icon size={16} /><div><p>{s.text}</p><small>{[s.about, relative(s.at, now) === 'now' ? 'just now' : `${relative(s.at, now)} ago`].filter(Boolean).join(', ')}</small></div><em className={s.state}>{STATES[s.state]}</em>
          {s.state === 'new' && <IconButton label="Take it back" onClick={() => void takeBack(s.id).catch(e => toast(errorText(e)))}><Trash2 size={14} /></IconButton>}</motion.article>) })}</AnimatePresence></section>}
    </div>
  )
}
export function Settings() { return <p className="dim">What you send is kept on this server, with your name, for whoever runs and builds it. If they’ve set it up, it also becomes an issue in VoidSync’s GitHub project, without your name. You can take it back until someone has looked at it.</p> }
