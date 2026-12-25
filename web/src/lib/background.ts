/** A picture of one's own behind the blocks. */
import { PIC, type BackPic, type Look } from '../../../shared/look.ts'
import { paintLook, updateMe, useSession } from '../state/session.ts'
import { toast } from '../state/ui.ts'
import { api, errorText } from './api.ts'
import { prepare, shrunk, upload } from './upload.ts'

const MOST = 2560
export function setPic(p: Partial<BackPic>, more: Partial<Look> = {}) {
  const { look } = useSession.getState(), next: Look = { ...look, ...more, pic: { ...(look.pic ?? PIC), ...p } }
  paintLook(next)
  return updateMe({ look: next })
}
/** Uploads it, as big as screens are, and shows it. */
export async function wearPicture(file: Blob, name = 'This picture') {
  const got = await prepare(file instanceof File ? file : new File([file], name, { type: file.type }))
  URL.revokeObjectURL(got.preview)
  if (got.video) throw new Error('The background has to be a picture, not a video.')
  const blob = await shrunk(got.blob, MOST), before = useSession.getState().look, { id } = await upload<{ id: string }>('POST', '/me/backgrounds', blob)
  await setPic({ file: id, folder: null }, { back: 'picture' })
  toast('That’s your background now.', { label: 'Undo', run: () => { paintLook(before); void updateMe({ look: before }) } })
}
export const wearing = (job: Promise<Blob>, name?: string) => job.then(b => wearPicture(b, name)).catch(e => toast(errorText(e)))
/** Someone else's background, copied, as theirs may go. */
export const copyBackground = async (file: string) => (await api<{ id: string }>('POST', '/me/backgrounds/copy', { file })).id
