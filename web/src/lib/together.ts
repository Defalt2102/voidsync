/**
 * Keeps one player at the spot the watchroom is at, and tells what the person did in it.
 * Every few moments it compares the player with the room. What differs is either the person's doing (they paused,
 * jumped or changed the speed: everyone follows) or the player's (it loaded, stalled, showed an ad: it catches up).
 */
import type { Player } from './players.ts'

export interface Want { rev: number; playing: boolean; rate: number; /** Where the video should be now, in seconds. */ pos: number }
export interface Did { playing: boolean; pos: number; rate: number }
export interface Hooks { want: () => Want; did: (d: Did) => void; ended: () => void; /** The browser wants a click before it plays sound. */ blocked: (on: boolean) => void }

/** What the person does counts once they've been still for this long, so dragging along the bar is one jump. */
const STILL = 350
export function follow(player: Player, hooks: Hooks) {
  /** While true, the player is still on its way to where it should be, and differences mean nothing. */
  let settling = true, since = performance.now(), nextTry = 0, wait = 1500
  let met = false, rev = -1, touched = 0, touchedFrom = 0, done = false, lead = 0
  let last: { pos: number; t: number } | null = null
  let calm = 0, pause = 4000, chase = 0
  /** What was wanted a moment ago. */
  let before: (Want & { t: number }) | null = null
  const slack = player.exact ? 0.5 : 1.5

  function settle(now: number) { settling = true; since = now; nextTry = now; wait = 1500; touched = touchedFrom = 0; last = null }

  function tick() {
    const r = player.read(), w = hooks.want(), now = performance.now()
    if (w.rev !== rev) {
      // The server confirming what was done here, see `steer` in state/rooms.ts. The player is there or on its way already.
      const same = !Number.isInteger(rev) && before && before.playing === w.playing && before.rate === w.rate && Math.abs(w.pos - before.pos - (w.playing ? ((now - before.t) / 1000) * w.rate : 0)) < 0.4
      rev = w.rev; done = false
      if (!same) settle(now)
    }
    before = { ...w, t: now }
    if (!r || r.live) return
    // The time it took to load isn't the browser refusing to play.
    if (!met) { met = true; settle(now) }
    const over = r.duration > 0 && w.pos >= r.duration - 0.4
    const off = w.pos - r.pos

    if (settling) {
      // A new speed takes players a moment, and some can't do it.
      const slow = r.rate !== w.rate && !player.nudged && now - since < 1500 && !over
      const there = slow ? false : over ? r.ended || (!w.playing && Math.abs(off) < slack) : !r.ended && (r.playing === w.playing || (!w.playing && r.idle)) && (Math.abs(off) < slack || (!w.playing && r.idle))
      if (there) {
        // Learns how long this player takes to jump.
        if (chase && w.playing && !over) lead = Math.min(3, Math.max(0, lead + off * 0.7))
        settling = false; chase = 0; calm = now; last = null
        hooks.blocked(false)
        return
      }
      if (now >= nextTry) {
        nextTry = now + wait; wait = Math.min(8000, wait * 1.6)
        if (over) player.seek(r.duration)
        else {
          if (r.rate !== w.rate) player.rate(w.rate)
          if (Math.abs(off) >= slack && !(r.idle && !w.playing)) { player.seek(w.pos + (w.playing ? lead : 0)); chase = now }
          if (w.playing !== r.playing) w.playing ? player.play(() => hooks.blocked(true)) : player.pause()
        }
      }
      if (w.playing && !over && r.idle && now - since > 4000) hooks.blocked(true)
      return
    }

    // The person's doing?
    const gone = last ? ((r.said.t - last.t) / 1000) * r.rate : 0, moved = last ? r.said.pos - last.pos : 0
    const jumped = !!last && !r.ended && (moved < -0.7 || moved > gone + 1 || (r.playing === false && moved > 0.7))
    const paused = w.playing && r.playing === false && !r.ended && !r.idle, resumed = !w.playing && r.playing === true
    const faster = r.rate !== w.rate && !player.nudged
    last = r.said
    if (jumped || (!touched && (paused || resumed || faster))) { touched = now; touchedFrom ||= now }
    if (touched) {
      if (now - touched < STILL || (r.playing === null && now - touchedFrom < 2500)) return
      touched = touchedFrom = 0
      const playing = r.playing ?? w.playing
      // They may be back where they were.
      if (!r.ended && (playing !== w.playing || Math.abs(off) > 0.6 || faster)) return hooks.did({ playing, pos: r.pos, rate: player.nudged ? w.rate : r.rate })
      return
    }
    if (r.ended) { if (w.playing && !done && (over || w.pos >= r.duration - 3)) { done = true; hooks.ended() } return }

    // The player's doing. A little off is made up by speed where that works, more by jumping.
    if (!w.playing || r.playing !== true || over) return
    if (Math.abs(off) < slack) {
      if (now - calm > 20_000) pause = 4000
      if (player.exact) player.nudge(Math.abs(off) < 0.05 ? 0 : off, w.rate)
      return
    }
    // A connection that can't keep up isn't made to jump all the time.
    if (now - calm < pause) return
    pause = Math.min(30_000, pause * 1.7)
    settle(now)
  }
  const timer = setInterval(tick, 200)
  player.onChange = tick
  return {
    /** From a click, so the browser lets it play. */
    start: () => { settle(performance.now()); player.play(() => hooks.blocked(true)) },
    /** Right to where the room is, even if it's only a little off. */
    again: () => { player.seek(hooks.want().pos); settle(performance.now()) },
    /** Something changed. Doesn't wait for the next look. */
    now: tick,
    settled: () => met && !settling,
    stop: () => { clearInterval(timer); player.destroy() },
  }
}
