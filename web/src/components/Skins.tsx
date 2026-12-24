/** What blocks are made of: for all of them in the profile, or for one in its settings. */
import { SKINS, type Skin } from '../../../shared/look.ts'

const names: Record<Skin, string> = { plain: 'Solid', glass: 'Glass', neon: 'Neon', polaroid: 'Polaroid', crt: 'Old screen', paper: 'Paper', bare: 'No frame' }
export const Skins = ({ value, all = false, onChange }: { value: Skin | null; /** For every block, so there's nothing to go along with. */ all?: boolean; onChange: (s: Skin | null) => void }) => (
  <div className="skins" role="radiogroup" aria-label="Style">{[...(all ? [] : [null]), ...SKINS].map(s => (
    <button key={s ?? 'usual'} type="button" role="radio" aria-checked={value === s} onClick={() => onChange(s)}><i data-of={s ?? 'usual'} aria-hidden><b /></i>{s ? names[s] : 'As usual'}</button>))}</div>
)
