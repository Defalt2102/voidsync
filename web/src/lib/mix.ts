/**
 * What a stream sounds like: what's shown, a microphone and a second device beside it, each on or off by itself. Viewers get all of
 * it as one track, which is always there, so nobody has to connect anew.
 */
export type Part = 'screen' | 'mic' | 'more'
interface Source { stream: MediaStream; node: MediaStreamAudioSourceNode; ear: AnalyserNode; on: boolean }

export function mix() {
  const all = new AudioContext({ latencyHint: 'interactive' }), out = all.createMediaStreamDestination(), parts = new Map<Part, Source>(), wave = new Float32Array(1024)
  void all.resume()
  return {
    track: out.stream.getAudioTracks()[0],
    /** Null takes it out. The stream itself is whoever's who put it there. */
    put(part: Part, stream: MediaStream | null, on = true) {
      const old = parts.get(part)
      if (old) { old.node.disconnect(); old.ear.disconnect(); parts.delete(part) }
      if (!stream?.getAudioTracks().length) return
      const node = all.createMediaStreamSource(stream), ear = all.createAnalyser()
      ear.fftSize = 1024; node.connect(ear)
      if (on) ear.connect(out)
      parts.set(part, { stream, node, ear, on })
    },
    turn(part: Part, on: boolean) { const p = parts.get(part); if (p && p.on !== on) { p.on = on; if (on) p.ear.connect(out); else p.ear.disconnect() } },
    /** How loud it is right now, from 0 to 1. */
    level(part: Part) {
      const p = parts.get(part)
      if (!p?.on) return 0
      p.ear.getFloatTimeDomainData(wave)
      let sum = 0
      for (const v of wave) sum += v * v
      return Math.max(0, Math.min(1, 1 + Math.log10(Math.sqrt(sum / wave.length) + 1e-6) / 2.6))
    },
    close() { for (const p of parts.values()) p.node.disconnect(); parts.clear(); void all.close() },
  }
}
