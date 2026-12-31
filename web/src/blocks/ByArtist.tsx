/** While a block shows one artist's works, or everything with one tag: which, and the way back to the block's own settings. */
import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import type { TagSite } from '../../../shared/types.ts'
import { IconButton } from '../components/ui.tsx'
import { toggleFollow, useFollowing } from '../state/library.ts'

interface Artist { key: string; name: string; /** It's a tag, not an artist. */ tag?: boolean }
export function ByArtist({ source, artist, onBack, children }: { source: TagSite; artist?: Artist | null; onBack: () => void; children: ReactNode }) {
  const following = useFollowing(source, artist?.key ?? '')
  if (!artist) return children
  return (
    // A new artist starts at the top.
    <div className="by-artist" key={`${artist.key}${artist.tag ? ' tag' : ''}`}>
      <header><IconButton label="Back to what this block showed" onClick={onBack}><ArrowLeft size={17} /></IconButton><b title={artist.name}>{artist.tag ? 'Tagged' : 'Works by'} {artist.name}</b>
        {/* Pixiv's tags can't be followed. */}
        {!(artist.tag && source === 'pixiv') && <button className="btn" onClick={() => void toggleFollow({ source, value: artist.key, label: artist.name })}>{following ? 'Unfollow' : 'Follow'}</button>}</header>
      <div>{children}</div>
    </div>
  )
}
export const NothingBy = ({ name, tag }: { name: string; tag?: boolean }) => <><p>{tag ? 'Nothing tagged' : 'Nothing by'} {name} to show.</p><p className="dim">This block’s settings may hide some works, such as sensitive ones.</p></>
