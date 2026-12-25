/** Pictures and videos in messages: one, or several as one stack. For chats and the chats of watchrooms. */
import { z } from 'zod'
import { sharedArt } from './board.ts'
import { MAX_STACK, type Attachment, type Piece } from '../shared/types.ts'

export const oneFile = z.object({ file: z.string().max(40), thumb: z.string().max(40).optional(), explicit: z.boolean().optional() }), oneArt = z.object({ art: sharedArt })
const side = z.number().int().min(1).max(20_000)
/** A picture that stays on its website, as that one doesn't hand out copies. Browsers load it from there, this server never does. */
export const oneAway = z.object({ away: z.object({ src: z.string().max(2000).regex(/^https:\/\/[^\s"'\\<>]+$/, 'That isn’t a picture’s address.'), w: side, h: side, title: z.string().max(300).default('') }), explicit: z.boolean().optional() })
export const asAway = (a: z.infer<typeof oneAway>): Piece => ({ kind: 'image', ...a.away, ...(a.explicit && { explicit: true }) })
export const stack = z.object({ stack: z.array(z.union([oneFile, oneArt, oneAway])).min(2).max(MAX_STACK, `A message can hold up to ${MAX_STACK} pictures and videos.`) })
export const asArt = (art: z.infer<typeof sharedArt>): Piece => ({ kind: 'art', src: art.thumb, w: art.w, h: art.h, title: `${art.title} by ${art.artist}`.slice(0, 300), link: art.url, art, ...(art.explicit && { explicit: true }) })
/** `claim` takes an upload for good. Call it in a transaction, so that either all of them are taken or none. */
export const stacked = (list: z.infer<typeof stack>['stack'], claim: (file: string, thumb?: string) => Attachment): Attachment =>
  ({ kind: 'stack', items: list.map(a => ('file' in a ? { ...claim(a.file, a.thumb), ...(a.explicit && { explicit: true }) } as Piece : 'away' in a ? asAway(a) : asArt(a.art))) })
/** The uploads in a message, which go when it does. Never an address elsewhere: its end could look like somebody's file. */
type File = Extract<Attachment, { kind: 'image' | 'video' }>
export const filesOf = (a: Attachment | null) => (a?.kind === 'stack' ? a.items : a ? [a] : []).filter((i): i is File => (i.kind === 'image' || i.kind === 'video') && i.src.startsWith('/api/files/'))
