import { Component, type ReactNode } from 'react'

/** Keeps one broken block from taking the canvas down with it. */
export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <div className="state"><p>This block stopped working.</p><button className="btn" onClick={() => this.setState({ failed: false })}>Restart block</button></div>
  }
}
