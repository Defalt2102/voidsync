/** A group's name and picture, for its owner. Nothing changes for anyone before “Save”. */
import { useEffect, useRef, useState } from 'react'
import { Pencil, X } from 'lucide-react'
import type { Conversation } from '../../../../shared/types.ts'
import { AvatarCrop } from '../../components/AvatarCrop.tsx'
import { IconButton } from '../../components/ui.tsx'
import { api, errorText } from '../../lib/api.ts'
import type { Item } from '../../lib/menu.ts'
import { useOverlay } from '../../lib/overlay.ts'
import { upload } from '../../lib/upload.ts'
import { useSession } from '../../state/session.ts'
import { useSocial } from '../../state/social.ts'
import { useUI } from '../../state/ui.ts'
import { GroupFace } from './GroupFace.tsx'
import './edit-group.css'

export const editGroup = (id: number) => useUI.setState({ editGroup: id })
export const editItem = (c: Conversation): Item | false => c.type === 'group' && c.ownerId === useSession.getState().me?.id && { label: 'Edit group', icon: Pencil, run: () => editGroup(c.id) }

export function EditGroup() {
  const id = useUI(s => s.editGroup), chat = useSocial(s => s.conversations.find(c => c.id === id)), dialog = useRef<HTMLDialogElement>(null), close = () => useUI.setState({ editGroup: null })
  useOverlay(dialog, !!chat, close)
  return <dialog ref={dialog} className="edit-group" aria-labelledby="edit-group" onCancel={e => { if (e.target !== e.currentTarget) return; e.preventDefault(); close() }}>{chat && <Form key={chat.id} chat={chat} onClose={close} />}</dialog>
}
function Form({ chat, onClose }: { chat: Conversation; onClose: () => void }) {
  const [name, setName] = useState(chat.name ?? ''), [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  // `undefined` leaves the picture as it is, null takes it away.
  const [next, setNext] = useState<{ blob: Blob; url: string } | null>(), input = useRef<HTMLInputElement>(null), path = `/conversations/${chat.id}`, picture = next === undefined ? chat.picture : next?.url
  useEffect(() => () => { if (next) URL.revokeObjectURL(next.url) }, [next])
  async function save() {
    setBusy(true); setError('')
    try {
      if (name.trim() !== chat.name) await api('PATCH', path, { name })
      if (next) await upload('PUT', `${path}/picture`, next.blob)
      else if (next === null && chat.picture) await api('DELETE', `${path}/picture`)
      onClose()
    } catch (e) { setError(errorText(e)); setBusy(false) }
  }
  return <>
    <form onSubmit={e => { e.preventDefault(); if (name.trim() && !busy) void save() }}>
      <header><h2 id="edit-group">Edit group</h2><IconButton label="Close" onClick={onClose}><X size={19} /></IconButton></header>
      <div className="face">
        <button type="button" aria-label={picture ? 'Change the picture' : 'Choose a picture'} title={picture ? 'Change the picture' : 'Choose a picture'} onClick={() => input.current!.click()}><GroupFace chat={{ id: chat.id, name, picture }} size={120} /><i><Pencil size={16} /></i></button>
        {picture && <button type="button" className="remove" onClick={() => setNext(null)}>Remove picture</button>}
        <input ref={input} type="file" hidden accept="image/*" onChange={e => { setFile(e.target.files![0] ?? null); e.target.value = '' }} />
      </div>
      <label className="field"><span className="label">Name</span><input data-first value={name} maxLength={50} onChange={e => setName(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save'}</button></footer>
    </form>
    {file && <AvatarCrop file={file} square title="The group’s new picture" onUse={blob => setNext({ blob, url: URL.createObjectURL(blob) })} onDone={() => setFile(null)} />}
  </>
}
