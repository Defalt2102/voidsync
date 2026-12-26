/** The popup that shows people on the canvas what Application mode is. An admin sends it, see Admin.tsx. The popup is components/Pitch.tsx. */
import { create } from 'zustand'
import { api } from '../lib/api.ts'
import { onLive } from '../lib/live.ts'

/** `preview`: an admin looks at it, which counts for nothing. */
export const usePitch = create<{ at: number; preview: boolean }>(() => ({ at: 0, preview: false }))
onLive(e => { if (e.t === 'pitch' && !(usePitch.getState().preview && e.at)) usePitch.setState({ at: e.at, preview: false }) })
export function putAway() {
  const { preview } = usePitch.getState()
  usePitch.setState({ at: 0, preview: false })
  if (!preview) api('POST', '/pitch/seen').catch(() => {})
}
