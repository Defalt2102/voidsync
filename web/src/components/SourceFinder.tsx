/**
 * Finds out where a picture is from. It goes from this browser to the site that's chosen, never to VoidSync's server: SauceNAO and IQDB
 * answer in a small window, as they only show their results themselves, and trace.moe, which knows scenes from anime, right here.
 */
import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Clapperboard, ImageUp, ScanSearch, X } from 'lucide-react'
import { errorText } from '../lib/api.ts'
import { useOverlay } from '../lib/overlay.ts'
import { fetchSource, maybePictures, sourcesIn, type Source } from '../lib/pictures.ts'
import { shrunk } from '../lib/upload.ts'
import { setWatched } from '../state/watchlist.ts'
import { toast, useUI } from '../state/ui.ts'
import { IconButton } from './ui.tsx'
import './source-finder.css'
import { scenesOf, type Scene } from '../lib/scenes.ts'

const SITES = [
  { id: 'saucenao', name: 'SauceNAO', what: 'Art and doujinshi, from Pixiv, Danbooru, X and more', to: 'https://saucenao.com/search.php' },
  { id: 'iqdb', name: 'IQDB', what: 'Danbooru, Gelbooru and other tagged collections', to: 'https://iqdb.org/' },
]

/** A form is the only way to hand a file to another site's page. The window is opened first, so it's a small one. */
function send(to: string, file: File) {
  const name = `source-${Date.now()}`, w = window.open('', name, `popup,width=1000,height=${Math.min(860, screen.availHeight - 80)}`)
  if (!w) return toast('The browser didn’t allow another window. Allow pop-ups for this site and try again.')
  const form = Object.assign(document.createElement('form'), { method: 'post', action: to, enctype: 'multipart/form-data', target: name, hidden: true }), input = Object.assign(document.createElement('input'), { type: 'file', name: 'file' }), data = new DataTransfer()
  data.items.add(file); input.files = data.files
  form.append(input); document.body.append(form); form.submit(); form.remove()
  // The other site gets no hold of this page.
  w.opener = null
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export function SourceFinder() {
  const asked = useUI(s => s.source), dialog = useRef<HTMLDialogElement>(null), close = () => useUI.setState({ source: null })
  useOverlay(dialog, !!asked, close)
  return <dialog ref={dialog} className="source-finder" aria-labelledby="source-title" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>{asked && <Finder start={asked === true ? null : asked} onClose={close} />}</dialog>
}
function Finder({ start, onClose }: { start: Promise<Blob> | null; onClose: () => void }) {
  const [file, setFile] = useState<{ file: File; url: string } | null>(null), [error, setError] = useState(''), [over, setOver] = useState(false), [busy, setBusy] = useState(!!start), [scenes, setScenes] = useState<Scene[] | 'busy' | null>(null), input = useRef<HTMLInputElement>(null)
  async function take(job: Promise<Blob>) {
    setBusy(true); setError(''); setScenes(null)
    try {
      const blob = await job
      if (!blob.type.startsWith('image/')) throw new Error('That isn’t a picture.')
      const small = await shrunk(blob, 1000, 'image/jpeg', 0.9), f = new File([small], 'picture.jpg', { type: small.type })
      setFile(old => { if (old) URL.revokeObjectURL(old.url); return { file: f, url: URL.createObjectURL(f) } })
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const from = (all: Source[]) => { const s = all[0]; if (s) void take(s instanceof File ? Promise.resolve(s) : fetchSource(s).then(r => { if (!('blob' in r)) throw new Error('This picture’s website doesn’t hand it out. Save it first, then drop the file here.'); return r.blob })) }
  useEffect(() => { if (start) void take(start) }, [start])
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { if (!e.clipboardData) return; const found = sourcesIn(e.clipboardData); if (found.length) { e.preventDefault(); from(found) } }
    addEventListener('paste', paste)
    return () => removeEventListener('paste', paste)
  }, [])
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url) }, [file])
  async function anime() {
    setScenes('busy'); setError('')
    try {
      const r = await fetch('https://api.trace.moe/search?anilistInfo&cutBorders', { method: 'POST', body: file!.file, headers: { 'Content-Type': file!.file.type }, credentials: 'omit', referrerPolicy: 'no-referrer' })
      if (!r.ok) throw new Error(r.status === 402 || r.status === 429 ? 'trace.moe has answered enough for now. Try again later.' : 'trace.moe didn’t answer. Try again later.')
      setScenes(scenesOf(await r.json()))
    } catch (e) { setScenes(null); setError(e instanceof TypeError ? 'trace.moe can’t be reached.' : errorText(e)) }
  }
  return (
    <div className={`frame ${over ? 'over' : ''}`} onDragOver={e => { if (maybePictures(e.dataTransfer.types)) { e.preventDefault(); setOver(true) } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={e => { if (!maybePictures(e.dataTransfer.types)) return; e.preventDefault(); setOver(false); from(sourcesIn(e.dataTransfer)) }}>
      <header><ScanSearch size={20} /><h2 id="source-title">Find a picture’s source</h2><IconButton label="Close" onClick={onClose}><X size={19} /></IconButton></header>
      <button type="button" className={`pick ${file ? 'has' : ''}`} data-first onClick={() => input.current!.click()}>{file ? <img src={file.url} alt="The picture you’re looking for" /> : <><ImageUp size={30} /><b>{busy ? 'Getting the picture…' : 'Drop, paste or choose a picture'}</b></>}</button>
      <input ref={input} type="file" hidden accept="image/*" onChange={e => { const f = e.target.files![0]; e.target.value = ''; if (f) void take(Promise.resolve(f)) }} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="ways">
        {SITES.map(s => <button key={s.id} type="button" disabled={!file || busy} onClick={() => send(s.to, file!.file)}><ScanSearch size={18} /><span><b>{s.name}</b><small>{s.what}</small></span><ArrowUpRight size={16} /></button>)}
        <button type="button" disabled={!file || busy || scenes === 'busy'} onClick={() => void anime()}><Clapperboard size={18} /><span><b>{scenes === 'busy' ? 'Looking…' : 'A scene from an anime'}</b><small>Which show, episode and minute, by trace.moe</small></span></button>
      </div>
      {Array.isArray(scenes) && (scenes.length ? <ul className="scenes">{scenes.map(s => <li key={s.id}><img src={s.image} alt="" referrerPolicy="no-referrer" /><span><b>{s.title}</b><small>{s.episode && `Episode ${s.episode}, `}{clock(s.at)}, {s.sure} % alike</small></span><button type="button" className="btn" onClick={() => { setWatched({ id: s.id, title: s.title, cover: '', total: null }, { state: 'planned' }); toast(`${s.title} is on your watchlist, as planned.`) }}>To the watchlist</button></li>)}</ul> : <p className="dim">No anime has a scene like this. Cropped or edited pictures are hard to find.</p>)}
      <small className="dim">The picture goes from your browser to the site you choose, and nowhere else.</small>
    </div>
  )
}
