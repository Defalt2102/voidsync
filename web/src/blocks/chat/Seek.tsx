/** The search field above long lists of people and chats. */
import { Search, X } from 'lucide-react'

export const Seek = ({ value, onChange, label }: { value: string; onChange: (q: string) => void; label: string }) => (
  <div className="seek"><Search size={15} /><input type="text" value={value} placeholder={label} aria-label={label} autoComplete="off" spellCheck={false} onChange={e => onChange(e.target.value)}
    onKeyDown={e => { if (e.key === 'Escape' && value) { e.stopPropagation(); onChange('') } if (e.key === 'Enter') e.preventDefault() }} />
    {value && <button type="button" aria-label="Clear" onClick={() => onChange('')}><X size={14} /></button>}</div>
)
