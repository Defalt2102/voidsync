/** Choosing one of the ready-made looks, one's own, or one of a friend. */
import { useEffect, useState, type FormEvent } from 'react'
import { Check, Copy, Ellipsis, Eye, EyeOff, Forward, Plus, Shirt, Trash2, Undo2 } from 'lucide-react'
import type { OwnTheme } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { openMenu, shareItem } from '../lib/menu.ts'
import { copyText } from '../lib/save.ts'
import { themes, worn, type Dress } from '../lib/themes.ts'
import { useSession, wear } from '../state/session.ts'
import { findTheme, keepOn, loadThemes, putOn, saveTheme, takeOff, tryOn, useThemes, wearsOwn } from '../state/themes.ts'
import { toast } from '../state/ui.ts'
import { IconButton, Toggle } from './ui.tsx'

const styleOf = (t: Pick<Dress, 'accent'> & { look: Pick<Dress['look'], 'tint'> }) => ({ '--hue': t.accent, '--h': t.look.tint?.[0] ?? 297, '--c': t.look.tint?.[1] ?? 1 }) as object
export function Themes() {
  const { theme, accent, look } = useSession(), now = worn(theme, accent, look)
  return (
    <div className="field"><span className="label">Themes</span>
      <div className="dresses" role="radiogroup" aria-label="Themes">{themes.map(t => (
        <button key={t.id} type="button" role="radio" aria-checked={now === t} data-light={t.theme === 'light' ? '' : undefined} data-look={t.id} style={styleOf(t)}
          onClick={e => {
            if (now === t) return
            const from = e.currentTarget.getBoundingClientRect(), before = { theme, accent, look }
            wear({ theme: t.theme, accent: t.accent, look: { ...look, ...t.look } }, from)
            toast(`You’re wearing ${t.name}.`, { label: 'Undo', run: () => wear(before, from) })
          }}>
          <i className="scene" aria-hidden><i /><i /></i><span>{now === t && <Check size={13} />}{t.name}</span></button>))}</div>
      <small>A theme sets colours, background and blocks at once. You can still change each part.</small>
      <Workshop /></div>
  )
}

/** What a theme someone made looks like, in small. */
function Swatch({ t, on, onClick }: { t: OwnTheme; on: boolean; onClick: (r: DOMRect) => void }) {
  const pic = t.look.back === 'picture' && t.look.pic?.file
  return (
    <button type="button" aria-pressed={on} data-light={t.theme === 'light' ? '' : undefined} data-look={t.look.back} style={styleOf(t)} title={t.by ? `${t.name} by ${t.by.displayName}` : t.name} onClick={e => onClick(e.currentTarget.getBoundingClientRect())}>
      <i className="scene" aria-hidden style={pic ? { backgroundImage: `url(/api/files/${pic})`, backgroundSize: 'cover', backgroundPosition: '50%' } : undefined}><i /><i /></i><span>{on && <Check size={13} />}{t.name}</span>{t.by && <small>{t.by.displayName}</small>}</button>)
}
function Workshop() {
  const { mine, friends, trying } = useThemes(), { theme, accent, look } = useSession(), [form, setForm] = useState<'save' | 'code' | null>(null), [name, setName] = useState(''), [open, setOpen] = useState(false), [code, setCode] = useState(''), [error, setError] = useState('')
  useEffect(() => { loadThemes().catch(e => setError(errorText(e))) }, [])
  const show = (f: typeof form) => { setError(''); setForm(form === f ? null : f) }
  const save = (e: FormEvent) => { e.preventDefault(); setError(''); saveTheme(name.trim(), open).then(t => { setForm(null); setName(''); toast(`${t.name} is saved. Its code is ${t.code}.`) }, x => setError(errorText(x))) }
  const look4 = (e: FormEvent) => { e.preventDefault(); const from = (e.currentTarget as HTMLElement).getBoundingClientRect(); setError(''); findTheme(code).then(t => { setForm(null); setCode(''); if (t.by) tryOn(t, from); else putOn(t, from) }, x => setError(errorText(x))) }
  const menu = (t: OwnTheme, by: Element) => {
    const share = shareItem({ body: `Theme “${t.name}”. Open your profile in VoidSync, choose “Use a code” under Themes and enter ${t.code}` })
    openMenu(by, [{ label: `Copy the code ${t.code}`, icon: Copy, run: () => copyText(t.code!).then(() => toast('Code copied.'), e => toast(errorText(e))) }, share && { ...share, icon: Forward },
      { label: t.open ? 'Hide it from friends' : 'Let friends try it on', icon: t.open ? EyeOff : Eye, run: () => api('PATCH', `/themes/${t.id}`, { open: !t.open }).then(() => toast(t.open ? 'Friends don’t see it anymore.' : 'Friends can try it on now.'), e => toast(errorText(e))) }],
      [{ label: 'Delete theme', icon: Trash2, danger: true, run: () => api('DELETE', `/themes/${t.id}`).catch(e => toast(errorText(e))) }])
  }
  const w = { theme, accent, look }
  return <div className="workshop">
    {mine.length > 0 && <><span className="label">Yours</span><ul className="dresses">{mine.map(t => <li key={t.id}><Swatch t={t} on={!trying && wearsOwn(t, w)} onClick={r => putOn(t, r)} /><IconButton label={`More about ${t.name}`} onClick={e => menu(t, e.currentTarget)}><Ellipsis size={15} /></IconButton></li>)}</ul></>}
    {friends.length > 0 && <><span className="label">Friends’ themes</span><ul className="dresses">{friends.map(t => <li key={t.id}><Swatch t={t} on={trying?.it.id === t.id} onClick={r => tryOn(t, r)} /></li>)}</ul></>}
    <div className="row"><button type="button" className="btn" aria-expanded={form === 'save'} onClick={() => show('save')}><Plus size={15} />Save this look</button><button type="button" className="btn" aria-expanded={form === 'code'} onClick={() => show('code')}>Use a code</button></div>
    {form === 'save' && <form onSubmit={save}><div className="row"><input autoFocus value={name} maxLength={24} placeholder="Name of the theme" aria-label="Name of the theme" onChange={e => setName(e.target.value)} /><button className="btn primary" disabled={!name.trim()}>Save</button></div>
      <Toggle label="Let friends try it on" on={open} onChange={setOpen} />
      <small>{look.back === 'picture' && look.pic?.folder ? 'Pictures from your collection stay yours, so the theme gets dots instead.' : look.back === 'picture' ? 'Your background picture goes with it.' : 'It keeps colours, background, style and corners. Text size stays each person’s own.'}</small></form>}
    {form === 'code' && <form onSubmit={look4}><div className="row"><input autoFocus className="code" value={code} maxLength={12} placeholder="ABCD-2345" aria-label="Code of a theme" autoComplete="off" spellCheck={false} onChange={e => setCode(e.target.value.toUpperCase())} /><button className="btn primary" disabled={code.replace(/[^A-Z0-9]/g, '').length !== 8}>Try on</button></div></form>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>
}

/** While trying one on. It stays on the screen, so people can look around first. */
export function TryingOn() {
  const t = useThemes(s => s.trying)
  return t && <div className="strip" role="status"><Shirt size={17} /><span>Trying on <b>{t.it.name}</b>{t.it.by && ` by ${t.it.by.displayName}`}</span>
    <button type="button" className="btn primary" onClick={e => void keepOn(e.currentTarget.getBoundingClientRect())}>Keep it</button><button type="button" className="btn" onClick={e => takeOff(e.currentTarget.getBoundingClientRect())}><Undo2 size={15} />Take it off</button></div>
}
