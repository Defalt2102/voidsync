/**
 * Keeps watched feeds fresh and pushes changes to the browsers showing them.
 * Each distinct feed is polled once, however many people watch it, and not at
 * all while nobody does.
 */
import type { WebSocket } from 'ws'
import type { ServerEvent } from '../shared/types.ts'
import type { Feeds } from './sources/index.ts'

interface Watch { clients: Set<WebSocket>; timer?: NodeJS.Timeout; signature?: string; last?: string }

export class Watcher {
  private watches = new Map<string, Watch>()
  private byClient = new Map<WebSocket, Set<string>>()
  private feeds: Feeds
  constructor(feeds: Feeds) { this.feeds = feeds }

  /** Replaces the set of feeds a connection watches. */
  set(ws: WebSocket, wanted: string[]) {
    const next = new Set(wanted)
    const before = this.byClient.get(ws) ?? new Set()
    for (const key of before) if (!next.has(key)) this.remove(ws, key)
    if (next.size) this.byClient.set(ws, next)
    else this.byClient.delete(ws)
    for (const key of next) if (!before.has(key)) this.add(ws, key)
  }

  private add(ws: WebSocket, key: string) {
    let w = this.watches.get(key)
    if (!w) {
      this.watches.set(key, (w = { clients: new Set() }))
      w.clients.add(ws)
      void this.poll(key, w)
    } else {
      w.clients.add(ws)
      if (w.last) ws.send(w.last)
    }
  }

  private remove(ws: WebSocket, key: string) {
    const w = this.watches.get(key)
    if (!w) return
    w.clients.delete(ws)
    if (w.clients.size) return
    clearTimeout(w.timer)
    this.watches.delete(key)
  }

  private async poll(key: string, w: Watch) {
    let every = 60_000
    try {
      const feed = this.feeds(key)
      if (!feed) return
      every = feed.every
      const page = await feed.load()
      const signature = JSON.stringify(page.items)
      if (signature !== w.signature) {
        w.signature = signature
        w.last = JSON.stringify({ t: 'feed', feed: key, page } satisfies ServerEvent)
        for (const ws of w.clients) ws.send(w.last)
      }
    } catch { every *= 2 /* The upstream is struggling. The block already shows why. */ }
    // Jitter keeps many feeds from hitting one site in the same instant.
    if (w.clients.size) w.timer = setTimeout(() => this.poll(key, w), every * (0.9 + Math.random() * 0.2)).unref()
  }
}
