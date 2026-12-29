/** The search in the header of the Danbooru, Gelbooru and Pixiv block, and the chosen tags below it. */
import type { ReactNode } from 'react'
import { Search } from 'lucide-react'
import { Chips, SuggestInput, type Suggestion } from '../components/ui.tsx'
import { toast } from '../state/ui.ts'
import { tagGoesOn } from '../state/wires.ts'
import type { BlockProps } from './registry.ts'

type Part = Pick<BlockProps, 'config' | 'setConfig'>
/** What's entered joins the chosen tags, which are then shown. It stays in the search too, and changing it there changes the tag. */
export function TagSearch({ block, config, setConfig, clean, suggest, hint }: BlockProps & { clean: (raw: string) => string | { error: string }; suggest?: (q: string) => Promise<Suggestion[]>; hint: string }) {
  const add = (raw: string, was?: string) => {
    const before = was ? clean(was) : ''
    const tag = clean(raw)
    if (typeof tag !== 'string') { toast(tag.error); return false }
    if (tag) { setConfig({ mode: 'tags', artist: null, tags: [...new Set<string>(config.tags.includes(before) ? config.tags.map((t: string) => (t === before ? tag : t)) : [...config.tags, tag])] }); void tagGoesOn(block, tag) }
    return true
  }
  // A narrow block has no room for its name beside it.
  return <div className={`tag-search ${block.w < 340 ? 'narrow' : ''}`}><Search size={15} /><SuggestInput label="Search tags" placeholder="Search tags" suggest={suggest} onAdd={add} keep /><small>{hint}</small></div>
}
export function Tagged({ config, setConfig, display, children }: Part & { display?: (tag: string) => string; children: ReactNode }) {
  const chosen = config.mode === 'tags' && !config.artist && config.tags.length > 0
  return <div className="tagged">{chosen && <Chips items={config.tags} display={display} onChange={tags => setConfig({ tags })} />}<div>{children}</div></div>
}
