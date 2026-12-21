import type { BlockProps } from './registry.ts'
import './small.css'

export const View = ({ config, setConfig }: BlockProps) =>
  <textarea className="note" value={config.text} maxLength={20000} placeholder="Write anything. It’s saved as you type." aria-label="Note" onChange={e => setConfig({ text: e.target.value })} />
export const Settings = () => null
