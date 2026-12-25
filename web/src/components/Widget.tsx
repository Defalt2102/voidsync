/** The whole page when it's a small window with one block in it, see lib/widget.ts. */
import { Suspense, useCallback, useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { Settings2, X } from 'lucide-react'
import { meta } from '../blocks/meta.ts'
import { registry, type ViewType } from '../blocks/registry.ts'
import { leave, WIDGET } from '../lib/widget.ts'
import { removeBlock, showBoardOf, updateConfig, useBoard } from '../state/board.ts'
import { useSession } from '../state/session.ts'
import { isSkin } from '../../../shared/look.ts'
import { BlockSettings } from './BlockSettings.tsx'
import { hueOf } from './BlockFrame.tsx'
import { Boundary } from './Boundary.tsx'
import { IconButton } from './ui.tsx'
import './widget.css'

export function Widget() {
  const id = WIDGET!, block = useBoard(s => s.blocks[id]), loaded = useBoard(s => s.loaded), moved = useBoard(s => !!s.elsewhere[id])
  const usual = useSession(s => s.look.skin), [settings, open] = useState(false), [had, seen] = useState(false)
  const setConfig = useCallback((c: Record<string, unknown>) => updateConfig(id, c), [id])
  useEffect(() => { if (moved) showBoardOf(id) }, [moved, id])
  const title = block ? block.title || meta[block.type].name : 'VoidSync'
  useEffect(() => { document.title = title }, [title])
  // Removed from the board, it goes here too.
  useEffect(() => { if (block) seen(true); else if (had && !moved) leave() }, [block, had, moved])
  if (!block || block.type === 'group') return loaded && !moved ? <main className="offline"><p>This block isn’t on your boards anymore.</p><button className="btn primary" onClick={leave}>Close</button></main> : null
  const { icon: Icon, View, Head } = registry[block.type as ViewType], skin = isSkin(block.config.skin) ? block.config.skin : usual
  return (
    <article className={`block widget block-${block.type} ${block.type === 'deskchat' ? 'block-chat' : ''}`} data-block={id} data-skin={skin === 'plain' ? undefined : skin} style={block.accent ? { '--hue': hueOf(block.accent) } as any : undefined}>
      <div className="shell">
        <header className="block-head"><Icon size={16} /><h2>{title}</h2>
          {Head && <Suspense fallback={null}><Head block={block} config={block.config} setConfig={setConfig} /></Suspense>}
          <IconButton label={settings ? 'Close settings' : 'Block settings'} aria-expanded={settings} onClick={() => open(!settings)}><Settings2 size={16} /></IconButton>
          <IconButton label="Back onto the board" onClick={leave}><X size={17} /></IconButton>
        </header>
        <div className="block-body"><Boundary>
          <Suspense fallback={null}><View block={block} config={block.config} setConfig={setConfig} /></Suspense>
          <AnimatePresence>{settings && <BlockSettings key="s" block={block} setConfig={setConfig} onRemove={() => removeBlock(id)} />}</AnimatePresence>
        </Boundary></div>
      </div>
    </article>
  )
}
