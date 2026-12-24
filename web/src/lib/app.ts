/** VoidSync as an app of its own on Android and Windows (and wherever else browsers offer it). */
import { create } from 'zustand'

interface Prompt extends Event { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }
const alone = matchMedia('(display-mode: standalone)')
/** `prompt` is there once the browser is ready to install it. `inside`: this window is the app. */
export const useApp = create<{ prompt: Prompt | null; inside: boolean; done: boolean }>(() => ({ prompt: null, inside: alone.matches || (navigator as { standalone?: boolean }).standalone === true, done: false }))
addEventListener('beforeinstallprompt', e => { e.preventDefault(); useApp.setState({ prompt: e as Prompt }) })
addEventListener('appinstalled', () => useApp.setState({ prompt: null, done: true }))
alone.addEventListener('change', () => useApp.setState({ inside: alone.matches }))
export async function install() {
  const { prompt } = useApp.getState()
  if (!prompt) return
  // It only works once.
  if ((await prompt.prompt()).outcome === 'accepted') useApp.setState({ prompt: null })
}
