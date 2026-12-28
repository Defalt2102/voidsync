import { INSTANCE } from './discordframe.ts'

/** The part that works in the background: public/sw.js. Browsers only offer that on https and localhost. Inside Discord there's nothing for it to do. */
let mine: Promise<ServiceWorkerRegistration | null> | undefined
export const worker = () => (mine ??= navigator.serviceWorker && !INSTANCE ? navigator.serviceWorker.register('/sw.js').catch(() => { mine = undefined; return null }) : Promise.resolve(null))
