/** The page runs inside Discord when this is set: Discord's name for the place it was opened in. Then nothing but components/InDiscord.tsx runs. */
const asked = new URLSearchParams(location.search)
export const INSTANCE = asked.has('frame_id') ? asked.get('instance_id') : null

/** YouTube's player. Discord's sandbox knows only the usual address, not the one with fewer cookies. */
export const YOUTUBE = INSTANCE ? 'https://www.youtube.com' : 'https://www.youtube-nocookie.com'

let home = ''
/** Where VoidSync is on the web. Inside Discord the page has another address, and only reaches this one through it. */
export const setHome = (url: string) => { home = url }
/** A file on this server, the way this page reaches it. */
export const nearby = (src: string) => (home && src.startsWith(`${home}/`) ? src.slice(home.length) : src)
