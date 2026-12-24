/** The part that works in the background: public/sw.js. Browsers only offer that on https and localhost. */
let mine: Promise<ServiceWorkerRegistration | null> | undefined
export const worker = () => (mine ??= navigator.serviceWorker ? navigator.serviceWorker.register('/sw.js').catch(() => { mine = undefined; return null }) : Promise.resolve(null))
