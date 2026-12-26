/** The icon at the bottom right that goes from the canvas to Application mode and back. */
import { LayoutDashboard, PanelsTopLeft } from 'lucide-react'
import { setView, useInApp } from '../state/app.ts'
import { IconButton } from './ui.tsx'

export function ModeSwitch() {
  const app = useInApp()
  return <IconButton className="mode-switch" label={app ? 'Back to the canvas' : 'Application mode'} onClick={e => setView(app ? 'canvas' : 'app', e.currentTarget.getBoundingClientRect())}>{app ? <LayoutDashboard size={18} /> : <PanelsTopLeft size={18} />}</IconButton>
}
