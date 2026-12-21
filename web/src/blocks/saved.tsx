import { useRef } from 'react'
import { Segmented } from '../components/ui.tsx'
import { useLibrary } from '../state/library.ts'
import { ArtWall, sizes } from './ArtWall.tsx'
import type { BlockProps } from './registry.ts'
import './feed.css'

export function View({ config }: BlockProps) {
  const saves = useLibrary(s => s.saves), loaded = useLibrary(s => s.loaded)
  const scroller = useRef<HTMLDivElement>(null)
  return (
    <div className="scroll feed" ref={scroller}>
      {saves.length ? <ArtWall items={saves} size={config.size} scroller={scroller} />
        : loaded && <div className="state"><p>Your collection is empty.</p><p className="dim">Press the star on any artwork to keep it here.</p></div>}
    </div>
  )
}
export const Settings = ({ config, setConfig }: BlockProps) => (
  <div className="field"><span className="label">Image size</span><Segmented label="Image size" value={config.size} options={sizes} onChange={size => setConfig({ size })} /></div>
)
