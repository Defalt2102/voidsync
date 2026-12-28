/** Palette: drop a picture, and its colours are there. To copy, or to put on VoidSync and Windows. */
import { useRef, useState, type CSSProperties } from 'react'
import { AppWindow, Check, ChevronLeft, Download, EyeOff, ImagePlus, LayoutGrid, Paintbrush, Pipette, RotateCcw, SwatchBook } from 'lucide-react'
import { ACCENT } from '../../../shared/types.ts'
import { useIntake } from '../lib/intake.ts'
import { fromHex, FORMATS, inkOn, shades, toLch, vivid, write, type Format, type Shade } from '../lib/colour.ts'
import { copyItem, offer, openMenu, openOne, shareItem } from '../lib/menu.ts'
import { fetchSource, type Source } from '../lib/pictures.ts'
import { copyText, save } from '../lib/save.ts'
import { mustDraw } from '../lib/honest.ts'
import { errorText } from '../lib/api.ts'
import { Segmented } from '../components/ui.tsx'
import { change, useBoard } from '../state/board.ts'
import { deskId } from '../state/desks.ts'
import { paintAccent, paintLook, updateMe, useSession } from '../state/session.ts'
import { toast } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import './palette.css'

/** A small copy to show, and the colours. Drawn small first, as that's quick and evens out noise. */
async function read(s: Source): Promise<{ src: string; shades: Shade[]; ratio: number }> {
  mustDraw()
  const got = await fetchSource(s)
  if ('src' in got) throw new Error('That website doesn’t let others read its pictures. Save the picture first, then drop the file.')
  if (got.video) { URL.revokeObjectURL(got.preview); throw new Error('This works with pictures only.') }
  try {
    const img = new Image()
    img.src = got.preview
    await img.decode()
    const draw = (side: number) => { const c = document.createElement('canvas'), f = Math.min(1, side / Math.max(got.w, got.h)); c.width = Math.max(1, Math.round(got.w * f)); c.height = Math.max(1, Math.round(got.h * f)); const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); return { c, g } }
    const { c, g } = draw(150), found = shades(g.getImageData(0, 0, c.width, c.height).data)
    if (!found.length) throw new Error('This picture is see-through everywhere.')
    // A block can't hold much, so this one has to stay small.
    let src = '', side = 420
    do { src = draw(side).c.toDataURL('image/webp', 0.72); if (!src.startsWith('data:image/webp')) src = draw(side).c.toDataURL('image/jpeg', 0.7); side *= 0.75 } while (src.length > 32_000 && side > 60)
    return { src, shades: found, ratio: got.w / got.h }
  } finally { URL.revokeObjectURL(got.preview) }
}

export function View({ block, config, setConfig }: BlockProps) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [use, setUse] = useState(false), file = useRef<HTMLInputElement>(null), turn = useRef(0), me = useSession(s => s.me!)
  const list: Shade[] = config.shades ?? [], as: Format = FORMATS.includes(config.as) ? config.as : 'hex'
  async function take(found: Source[]) {
    const s = found[0], mine = ++turn.current
    if (!s) return
    setBusy(true); setError(''); setUse(false)
    try {
      const r = await read(s)
      if (mine !== turn.current) return
      const art = 'art' in s && s.art ? { ...s.art, tags: [] } : null
      setConfig({ src: r.src, shades: r.shades, frame: r.ratio, art, covered: s.explicit ? me.id : null })
    } catch (e) { if (mine === turn.current) setError(errorText(e)) } finally { if (mine === turn.current) setBusy(false) }
  }
  const { over, on } = useIntake(f => void take(f)), [bare, setBare] = useState(false), veiled = !!config.covered && config.covered !== me.id && !me.explicit && !bare
  const copy = (hex: string) => copyText(write(hex, as)).then(() => toast(`${write(hex, as)} copied.`), e => toast(errorText(e)))
  const all = () => list.map(s => write(s.hex, as)).join('\n'), css = () => `:root {\n${list.map((s, i) => `  --colour-${i + 1}: ${write(s.hex, as)};`).join('\n')}\n}`
  const pick = <input ref={file} type="file" hidden accept="image/*" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void take([{ file: f }]) }} />
  if (!list.length) return (
    <div className={`shades state ${over ? 'over' : ''}`} {...on}>{pick}<Pipette size={26} /><p className="dim">{busy ? 'Looking at it…' : 'Drop a picture here, paste one, or drag an artwork over. Its colours show at once.'}</p>{error && <p className="error" role="alert">{error}</p>}<button type="button" className="btn primary" disabled={busy} onClick={() => file.current!.click()}><ImagePlus size={16} />Pick a picture</button></div>)
  return (
    <div className={`shades ${over ? 'over' : ''} ${busy ? 'busy' : ''}`} {...on} onContextMenu={e => offer(e, [{ label: 'Another picture', icon: ImagePlus, run: () => file.current!.click() }, { label: 'Copy all colours', icon: SwatchBook, more: [copyItem('As a list', all()), copyItem('As CSS', css())] }, shareItem({ body: list.map(s => s.hex.toUpperCase()).join('  ') })])}>
      {pick}
      <div className="palette-pic" style={{ '--ratio': config.frame ?? 1 } as CSSProperties}>
        <button type="button" title={config.art && !veiled ? 'Open it' : undefined} onClick={() => (veiled ? setBare(true) : config.art && openOne(config.art)())}><img className={veiled ? 'veiled' : ''} src={config.src} alt={config.art?.title ?? 'The picture these colours are from'} draggable={false} />{veiled && <span><EyeOff size={16} />Explicit. Click to see it</span>}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {use ? <Use list={list} desk={!!deskId(block.board)} onBack={() => setUse(false)} /> : <>
        <div className="swatch-bar">{list.map(s => <button key={s.hex} type="button" title={`Copy ${write(s.hex, as)}`} style={{ background: s.hex, color: inkOn(s.hex), flexGrow: 0.5 + Math.sqrt(s.part) } as CSSProperties} onClick={() => void copy(s.hex)}
          onContextMenu={e => offer(e, FORMATS.map(f => copyItem(`Copy ${write(s.hex, f)}`, write(s.hex, f))))}><b>{write(s.hex, as)}</b><small>{Math.max(1, Math.round(s.part * 100))} %</small></button>)}</div>
        <footer><button type="button" className="btn" title="How colours are written" onClick={e => openMenu(e.currentTarget, FORMATS.map(f => ({ label: { hex: 'HEX', rgb: 'RGB', hsl: 'HSL', oklch: 'OKLCH' }[f], icon: f === as ? Check : undefined, run: () => setConfig({ as: f }) })), [copyItem('Copy all as a list', all()), copyItem('Copy all as CSS', css())])}><SwatchBook size={15} />{as.toUpperCase()}</button>
          <button type="button" className="btn primary" onClick={() => setUse(true)}><Paintbrush size={15} />Use these colours</button></footer></>}
    </div>
  )
}

/** Puts it on VoidSync, on the blocks of this board, or on Windows. Everything can be taken back. */
function Use({ list, desk, onBack }: { list: Shade[]; desk: boolean; onBack: () => void }) {
  const start = vivid(list), [chosen, setChosen] = useState(() => list.find(s => start && toLch(s.hex).h === start.h)?.hex ?? list[0].hex), { h, c } = toLch(chosen), grey = c < 0.02, theme = useSession(s => s.theme), tinted = useSession(s => !!s.look.tint || s.accent !== ACCENT)
  const whole = async (tint: [number, number] | null, accent: number, said: string) => {
    const { look, accent: before } = useSession.getState(), old = look.tint, set = (t: typeof tint, a: number) => { const next = { ...useSession.getState().look, tint: t }; paintLook(next); paintAccent(a); return updateMe({ look: next, accent: a }) }
    await set(tint, accent)
    toast(said, { label: 'Undo', run: () => void set(old, before) })
  }
  // The background takes the colour that covers most, the accent the one that was chosen.
  const ground = [...list].sort((a, b) => b.part * (0.02 + toLch(b.hex).c) - a.part * (0.02 + toLch(a.hex).c))[0], g = toLch(ground.hex), strength = Math.min(1.5, Math.max(0.15, g.c * 14))
  function blocks() {
    const all = Object.values(useBoard.getState().blocks), hues = list.map(s => toLch(s.hex)).filter(l => l.c > 0.03).sort((a, b) => b.c - a.c).map(l => String(Math.round(l.h) || 360)), old = all.map(b => [b.id, { accent: b.accent }] as const)
    if (!hues.length) return toast('This picture has no strong colours for that.')
    change(Object.fromEntries([...all].sort((a, b) => a.y - b.y || a.x - b.x).map((b, i) => [b.id, { accent: hues[i % hues.length] }])))
    toast('Every block has a colour from the picture.', { label: 'Undo', run: () => change(Object.fromEntries(old)) })
  }
  return (
    <div className="palette-use">
      <header><button type="button" className="btn ghost" onClick={onBack}><ChevronLeft size={16} />Colours</button><small>Accent</small></header>
      <div className="pick-one" role="radiogroup" aria-label="Accent">{list.map(s => <button key={s.hex} type="button" role="radio" aria-checked={s.hex === chosen} aria-label={s.hex} title={s.hex} style={{ background: s.hex, color: inkOn(s.hex) }} onClick={() => setChosen(s.hex)}>{s.hex === chosen && <Check size={16} />}</button>)}</div>
      <div className="ways">
        <button type="button" disabled={grey} onClick={() => void whole([g.h, strength], Math.round(h), 'VoidSync wears these colours now.')}><Paintbrush size={18} /><span><b>All of VoidSync</b><small>Background, blocks and accent, on all your devices</small></span></button>
        <button type="button" disabled={grey} onClick={() => void whole(useSession.getState().look.tint, Math.round(h), 'That’s your accent colour now.')}><Pipette size={18} /><span><b>Only the accent colour</b><small>{grey ? 'Grey has no hue. Pick another one above.' : 'Buttons, icons and highlights'}</small></span></button>
        <button type="button" onClick={blocks}><LayoutGrid size={18} /><span><b>The blocks on this board</b><small>{desk ? 'Each gets one of the colours, for everyone here' : 'Each gets one of the colours'}</small></span></button>
        {!/Android|iPhone|iPad/.test(navigator.userAgent) && <button type="button" onClick={e => openMenu(e.currentTarget, [
          { label: 'Download a Windows theme', icon: Download, run: () => { save(windowsTheme(chosen, theme === 'dark'), 'VoidSync palette.theme'); toast('Open the file to put it on. It sets the accent colour and dark or light mode.') } },
          { label: 'Copy the colour, open Windows settings', icon: AppWindow, run: () => { void copyText(chosen.toUpperCase()); toast('Copied. In Colours, pick “View colours” under the accent colour and paste it.'); location.href = 'ms-settings:colors' } }])}><AppWindow size={18} /><span><b>Windows</b><small>Its accent colour and {theme} mode, for title bars, Start and the taskbar</small></span></button>}
        {tinted && <button type="button" onClick={() => void whole(null, ACCENT, 'VoidSync is violet again.')}><RotateCcw size={18} /><span><b>Back to the usual violet</b></span></button>}
      </div>
    </div>
  )
}
/** What Windows itself writes when someone saves a theme, without the parts that would change sounds, cursors or the wallpaper. */
function windowsTheme(hex: string, dark: boolean) {
  const mode = dark ? 'Dark' : 'Light', n = fromHex(hex).map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()
  return new Blob([['[Theme]', `DisplayName=VoidSync ${hex.toUpperCase()}`, '', '[VisualStyles]', 'Path=%ResourceDir%\\Themes\\Aero\\Aero.msstyles', 'ColorStyle=NormalColor', 'Size=NormalSize', 'AutoColorization=0', `ColorizationColor=0XC4${n}`, `SystemMode=${mode}`, `AppMode=${mode}`, '', '[MasterThemeSelector]', 'MTSM=RJSPBS', ''].join('\r\n')], { type: 'application/octet-stream' })
}

export function Settings({ block, config, setConfig }: BlockProps) {
  return <>
    <div className="field"><span className="label">Write colours as</span><Segmented<Format> label={`Colours ${block.id}`} value={config.as ?? 'hex'} onChange={as => setConfig({ as })} options={[['hex', 'HEX'], ['rgb', 'RGB'], ['hsl', 'HSL'], ['oklch', 'OKLCH']]} /></div>
    <p className="dim">Drop or paste another picture on the block any time. A Windows theme only changes the accent colour and dark or light mode.</p>
    {config.shades && <button type="button" className="btn" onClick={() => setConfig({ src: null, shades: null, art: null, covered: null })}>Clear it</button>}
  </>
}
