/** Choosing what a stream takes its sound and webcam from, before and while it's on. */
import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { IconButton } from '../../components/ui.tsx'
import { nameDevices, pickDevice, useDevices, whyNot, type Device, type Use } from '../../lib/devices.ts'
import { openMenu } from '../../lib/menu.ts'
import { loudness, setCam, setSource, switchSource, useStreams } from '../../state/streams.ts'
import { toast } from '../../state/ui.ts'

/** The microphone isn't offered again as the second device. Everyone would hear it twice. */
const choices = (use: Use, { sounds, cams, picks }: ReturnType<typeof useDevices.getState>) => (use === 'cam' ? cams : use === 'more' ? sounds.filter(d => d.id !== picks.mic?.id) : sounds)
const NONE: Record<Use, string> = { mic: 'No microphone found.', more: 'No other sound device found. Plug one in, or install a virtual cable.', cam: 'No webcam found.' }

/** The webcam that's open right now. Without a pick it's the first that had a picture, so people should see which. */
function camNow() { const m = useStreams.getState().mine; return (m?.what === 'cam' ? m.stream : m?.face)?.getVideoTracks()[0]?.getSettings().deviceId }
export async function chooseDevice(by: Element, use: Use) {
  try { await nameDevices(use === 'cam' ? 'video' : 'audio') } catch (e) { return toast(whyNot(e, use)) }
  const s = useDevices.getState(), list = choices(use, s), now = (use === 'cam' && camNow()) || s.picks[use]?.id
  if (!list.length) return toast(NONE[use])
  // Picking one also turns it on.
  const take = (d?: Device) => { pickDevice(use, d); if (use !== 'cam') void setSource(use, true); else if (useStreams.getState().mine?.what === 'cam') switchSource('cam').catch(e => toast(e.message)); else void setCam(true) }
  openMenu(by, [use === 'mic' && { label: `The usual one${now ? '' : ' (now)'}`, run: () => take() }, ...list.map(d => ({ label: `${d.name}${d.id === now ? ' (now)' : ''}`, run: () => take(d) }))])
}
/** `open` is the one that's on, if nobody picked one. */
export function DeviceSelect({ use, open }: { use: Use; open?: string }) {
  const s = useDevices(), list = choices(use, s), now = s.picks[use]
  useEffect(() => { nameDevices(use === 'cam' ? 'video' : 'audio').catch(e => toast(whyNot(e, use))) }, [use])
  const gone = now && !list.some(d => d.id === now.id)
  return (
    <select className="live-device" aria-label={use === 'mic' ? 'Microphone' : use === 'more' ? 'Second sound device' : 'Webcam'} value={now?.id ?? (list.some(d => d.id === open) ? open : '')} onChange={e => pickDevice(use, list.find(d => d.id === e.target.value))}>
      <option value="" disabled={use === 'more'}>{use === 'more' ? (list.length ? 'Choose a device' : 'No other sound device found') : use === 'cam' ? 'The first with a picture' : 'The usual one'}</option>
      {gone && <option value={now.id}>{now.name} (not connected)</option>}
      {list.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
    </select>
  )
}
/** One thing that's sent or not, and beside it which device it comes from. Sounds light up while something is heard. */
export function Switch({ use, on, label, icon, which, onFlip }: { use: Use; on: boolean; label: string; icon: ReactNode; which: string; onFlip: (by: Element) => void }) {
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!on || use === 'cam') return
    const t = setInterval(() => box.current?.style.setProperty('--loud', loudness(use).toFixed(2)), 120)
    return () => { clearInterval(t); box.current?.style.removeProperty('--loud') }
  }, [on, use])
  return <span ref={box} className={`live-share live-switch ${on ? 'sends' : ''} ${use === 'mic' && !on ? 'off' : ''}`}><IconButton label={label} aria-pressed={on} onClick={e => onFlip(e.currentTarget)}>{icon}</IconButton><IconButton label={which} onClick={e => void chooseDevice(e.currentTarget, use)}><ChevronDown size={14} /></IconButton></span>
}
