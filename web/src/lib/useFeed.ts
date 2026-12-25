import { useCallback, useEffect, useRef, useState } from 'react'
import type { Page } from '../../../shared/types.ts'
import { errorText } from './api.ts'
import { FEW, fewer } from './fewer.ts'
import { loadFeed, useEpoch, watchFeed } from './feeds.ts'

interface State<T> { items: T[]; next: number | null; page?: Page<T>; loading: boolean; error?: string; waiting: T[]; /** The last entry of each page, and where it went on from there. */ ends: { key: string; next: number }[] }
const start = { items: [], next: null, loading: true, waiting: [], ends: [] }
const MAX_ITEMS = 600
const LOOK = 15_000

/**
 * Loads a feed, pages through it, and keeps it live. New items slide in on
 * their own while the reader is at the top, and wait behind a pill otherwise.
 * A `ranked` feed has its own order: at the top it's put in that order again, and further down it stays put.
 */
export function useFeed<T>(address: string | null, keyOf: (t: T) => string, replace = false, ranked = false) {
  const epoch = useEpoch(s => s.n)
  const [state, set] = useState<State<T>>(start)
  const scroller = useRef<HTMLDivElement>(null)
  const run = useRef(0)
  const busy = useRef(false), tries = useRef(0)
  const key = useRef(keyOf)

  const merge = useCallback((page: Page<T>) => {
    set(s => {
      if (replace || !s.items.length) return { items: page.items, next: page.next, page, loading: false, waiting: [], ends: ending(page, key.current) }
      const known = new Set(s.items.map(key.current))
      const fresh = page.items.filter(i => !known.has(key.current(i)))
      const base = { ...s, page, loading: false, error: undefined }
      if (!fresh.length) return { ...base, waiting: [] }
      if (ranked) {
        if ((scroller.current?.scrollTop ?? 0) > 60) return s
        const now = new Set(page.items.map(key.current))
        return { ...s, page, loading: false, error: undefined, items: [...page.items, ...s.items.filter(i => !now.has(key.current(i)))].slice(0, MAX_ITEMS), waiting: [] }
      }
      const reading = (scroller.current?.scrollTop ?? 0) > 60
      return reading ? { ...base, waiting: fresh } : { ...base, items: [...fresh, ...s.items].slice(0, MAX_ITEMS), waiting: [] }
    })
  }, [replace, ranked])

  const load = useCallback(async () => {
    const mine = ++run.current
    busy.current = false
    tries.current = 0
    if (!address) return set({ ...start, loading: false })
    set(start)
    try {
      const page = await loadFeed<T>(address)
      if (mine === run.current) merge(page)
    } catch (e) {
      if (mine === run.current) set({ ...start, loading: false, error: errorText(e) })
    }
  }, [address, merge])

  useEffect(() => {
    void load()
    if (!address) return
    const stop = watchFeed(address, merge)
    return () => { run.current++; stop() }
  }, [address, load, merge, epoch])

  const more = useCallback(async () => {
    if (!address || busy.current || !state.next || state.items.length >= MAX_ITEMS) return
    busy.current = true
    const mine = run.current
    try {
      const page = await loadFeed<T>(`${address}&page=${state.next}`)
      if (mine !== run.current) return
      tries.current = 0
      set(s => {
        const known = new Set([...s.items, ...s.waiting].map(key.current))
        return { ...s, items: [...s.items, ...page.items.filter(i => !known.has(key.current(i)))], next: page.next, ends: [...s.ends, ...ending(page, key.current)] }
      })
    } catch {
      if (mine !== run.current) return
      const { next } = state
      set(s => ({ ...s, next: null }))
      // Offline for a moment isn't the end of the list.
      if (tries.current++ < 3) setTimeout(() => { if (mine === run.current) set(s => (s.next === null ? { ...s, next } : s)) }, 10_000 * tries.current)
    } finally { if (mine === run.current) busy.current = false }
  }, [address, state.next, state.items.length])

  // Whoever reads down there keeps it: only what's well below them goes, once they've stayed put for a while.
  const long = state.items.length > FEW + 40 && !replace
  useEffect(() => {
    if (!long) return
    let was = -1
    const t = setInterval(() => {
      const el = scroller.current
      if (!el?.clientHeight || busy.current) return
      if (was !== (was = el.scrollTop)) return
      set(s => fewer(s, key.current, Math.ceil(((el.scrollTop + el.clientHeight * 4) / el.scrollHeight) * s.items.length)))
    }, LOOK)
    return () => clearInterval(t)
  }, [long])

  const showWaiting = useCallback(() => {
    scroller.current?.scrollTo({ top: 0, behavior: 'smooth' })
    set(s => ({ ...s, items: [...s.waiting, ...s.items].slice(0, MAX_ITEMS), waiting: [] }))
  }, [])

  return { ...state, scroller, reload: load, more, showWaiting }
}
const ending = <T,>(page: Page<T>, keyOf: (t: T) => string) => (page.next && page.items.length ? [{ key: keyOf(page.items.at(-1)!), next: page.next }] : [])
export type Feed<T> = ReturnType<typeof useFeed<T>>

export function address(kind: string, params: Record<string, string | string[] | boolean | undefined>) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    const s = Array.isArray(v) ? v.join(',') : v === true ? '1' : v || ''
    if (s) q.set(k, s)
  }
  return `${kind}?${q}`
}
