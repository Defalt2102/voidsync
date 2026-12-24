/** Whether the first steps (components/Welcome.tsx) are still to be shown: once in each browser, to whoever creates an account there. */
import { useUI } from '../state/ui.ts'

const KEY = 'voidsync-welcome'
const read = () => { try { return localStorage.getItem(KEY) } catch { return 'done' } }
const write = (s: 'due' | 'done') => { try { localStorage.setItem(KEY, s) } catch { /* private mode */ } }
/** Reloading before they were closed doesn't skip them. */
export const welcomeWaits = () => read() === 'due'
export function welcome() { if (read() !== 'done') { write('due'); useUI.setState({ welcome: true }) } }
export function welcomed() { write('done'); useUI.setState({ welcome: false }) }
