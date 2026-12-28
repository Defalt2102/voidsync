import { Suspense, useLayoutEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { Check, Trash2 } from 'lucide-react'
import type { Block } from '../../../shared/types.ts'
import { meta } from '../blocks/meta.ts'
import { registry, type ViewType } from '../blocks/registry.ts'
import { updateBlock, useBoard } from '../state/board.ts'
import { useSession } from '../state/session.ts'
import { accents, hueOf } from './BlockFrame.tsx'
import { isSkin } from '../../../shared/look.ts'
import { usePhone } from './Phone.tsx'
import { Skins } from './Skins.tsx'
import { spring } from './ui.tsx'

export function BlockSettings({ block, setConfig, onRemove }: { block: Block; setConfig: (c: Record<string, unknown>) => void; onRemove: () => void }) {
  const site = useSession(s => s.accent)
  const { Settings } = registry[block.type as ViewType]
  const close = () => useBoard.setState({ settings: null })
  /** Until they've slid out, their block looks different. */
  const el = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const around = ['.block', '.shell', '.block-body'].flatMap(s => el.current!.closest<HTMLElement>(s) ?? [])
    for (const a of around) a.dataset.set = ''
    return () => { for (const a of around) delete a.dataset.set }
  }, [])
  return (
    <motion.section ref={el} className="block-settings" aria-label="Block settings" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={spring}
      onKeyDown={e => { if (e.key === 'Escape') close() }}>
      <div className="scroll pad">
        <Suspense fallback={null}><Settings block={block} config={block.config} setConfig={setConfig} /></Suspense>
        <label className="field"><span className="label">Block name</span>
          <input value={block.title ?? ''} maxLength={60} placeholder={meta[block.type].name} onChange={e => updateBlock(block.id, { title: e.target.value || undefined })} /></label>
        <div className="field"><span className="label">Colour</span>
          <div className="swatches" role="radiogroup" aria-label="Colour">
            <button type="button" role="radio" className="site" aria-checked={!block.accent} aria-label="Your accent colour" title="Your accent colour" style={{ '--hue': site } as any} onClick={() => updateBlock(block.id, { accent: undefined })}>{!block.accent && <Check size={14} />}</button>
            {Object.entries(accents).map(([name, hue]) => (
              <button key={name} type="button" role="radio" aria-checked={block.accent === name} aria-label={name} title={name} style={{ '--hue': hue } as any}
                onClick={() => updateBlock(block.id, { accent: name })}>{block.accent === name && <Check size={14} />}</button>
            ))}
            {block.accent && !accents[block.accent] && <button type="button" role="radio" aria-checked aria-label="From a palette" title="From a palette" style={{ '--hue': hueOf(block.accent) } as any}><Check size={14} /></button>}
          </div></div>
        {!usePhone() && <div className="field"><span className="label">Style</span><Skins value={isSkin(block.config.skin) ? block.config.skin : null} onChange={skin => setConfig({ skin: skin ?? undefined })} /></div>}
      </div>
      <footer><button className="btn danger" onClick={() => { close(); onRemove() }}><Trash2 size={15} />Remove</button><button className="btn primary" onClick={close}>Done</button></footer>
    </motion.section>
  )
}
