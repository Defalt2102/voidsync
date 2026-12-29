/** Whether the compass is shown on the canvas. A choice of this browser, like snap lines. */
import { create } from 'zustand'

const PLACE = 'voidsync-compass'
export const useCompass = create<{ on: boolean }>(() => ({ on: (() => { try { return localStorage.getItem(PLACE) !== 'off' } catch { return true } })() }))
export function setCompass(on: boolean) { useCompass.setState({ on }); try { localStorage.setItem(PLACE, on ? 'on' : 'off') } catch { /* private mode */ } }
