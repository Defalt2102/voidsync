/** While a block shows one artist's works: whose they are, and the way back to the block's own settings. */
import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import type { Source } from '../../../shared/types.ts'
import { IconButton } from '../components/ui.tsx'
import { toggleFollow, useFollowing } from '../state/library.ts'

interface Artist { key: string; name: string }
export function ByArtist({ source, artist, onBack, children }: { source: Source; artist?: Artist | null; onBack: () => void; children: ReactNode }) {
  const following = useFollowing(source, artist?.key ?? '')
  if (!artist) return children
  return (
    // A new artist starts at the top.
    <div className="by-artist" key={artist.key}>
      <header><IconButton label="Back to what this block showed" onClick={onBack}><ArrowLeft size={17} /></IconButton><b title={artist.name}>Works by {artist.name}</b>
        <button className="btn" onClick={() => void toggleFollow({ source, value: artist.key, label: artist.name })}>{following ? 'Unfollow' : 'Follow'}</button></header>
      <div>{children}</div>
    </div>
  )
}
export const NothingBy = ({ name }: { name: string }) => <><p>Nothing by {name} to show.</p><p className="dim">This block’s settings may hide some works, such as sensitive ones.</p></>
