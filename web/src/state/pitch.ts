/** Popups that show people something new: Application mode, and importing from MyAnimeList. Who gets them is decided in server/pitch.ts, an admin sends them in Admin.tsx. The popups are components/Pitch.tsx and MalNews.tsx. */
import { create } from 'zustand'
import { api } from '../lib/api.ts'
import { onLive } from '../lib/live.ts'

function popup(t: 'pitch' | 'mal-news') {
  /** `preview`: an admin looks at it, which counts for nothing. `busy`: it's being used here, so it stays although it counts as seen. */
  const use = create<{ at: number; preview: boolean; busy: boolean }>(() => ({ at: 0, preview: false, busy: false })), seen = () => { if (!use.getState().preview) api('POST', `/${t}/seen`).catch(() => {}) }
  onLive(e => { if (e.t === t && !use.getState().busy && !(use.getState().preview && e.at)) use.setState({ at: e.at, preview: false }) })
  return { use, begin() { if (!use.getState().busy) { use.setState({ busy: true }); seen() } }, putAway() { if (!use.getState().busy) seen(); use.setState({ at: 0, preview: false, busy: false }) } }
}
const app = popup('pitch'), mal = popup('mal-news')
export const usePitch = app.use, putAway = app.putAway
export const useMalNews = mal.use, putMalAway = mal.putAway, beginMal = mal.begin
