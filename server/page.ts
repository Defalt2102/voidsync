/** The page itself. Its preview in chats needs full addresses, which only the request knows, as everyone's VoidSync lives somewhere else. */
import { readFileSync } from 'node:fs'
import { framed } from './discordroom.ts'
import type { Request, Response } from 'express'

/** Where someone reached this server, or nothing if that can't be a host. Behind a proxy, only the proxy knows about https. */
export function originOf(host: string | undefined, secure: boolean, forwarded?: string) {
  if (!host || !/^(?:[\w-]+(?:\.[\w-]+)*|\[[\da-f:]+\])(?::\d{1,5})?$/i.test(host)) return ''
  return `${secure || forwarded?.split(',')[0].trim() === 'https' ? 'https' : 'http'}://${host}`
}
export const page = (file: string) => (req: Request, res: Response) => {
  // Read each time: an update may have replaced it.
  const html = readFileSync(file, 'utf8').replaceAll('{{origin}}', originOf(req.headers.host, req.secure, req.get('x-forwarded-proto')))
  framed(req, res)
  res.set({ 'Cache-Control': 'no-cache', Vary: 'Host, X-Forwarded-Proto' }).type('html').send(html)
}
