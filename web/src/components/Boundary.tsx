import { Component, type ReactNode } from 'react'
import { NotLoaded } from '../lib/fresh.ts'

/** Keeps one broken block from taking the canvas down with it. */
export class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(e: unknown) { return { error: e instanceof Error ? e : new Error(String(e)) } }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    // What didn't load stays that way until the page starts over.
    if (error instanceof NotLoaded) return <div className="state"><p>This block couldn’t be loaded.</p><p className="dim">Check your connection.</p><button className="btn" onClick={() => location.reload()}>Try again</button></div>
    return <div className="state"><p>This block stopped working.</p><p className="dim">{error.message.slice(0, 200)}</p><button className="btn" onClick={() => this.setState({ error: null })}>Restart block</button></div>
  }
}
