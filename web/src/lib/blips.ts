/** Short sounds around streams, made here from a few tones. Follows the setting for sounds. */
import { usePings } from '../state/pings.ts'

const TONES = { start: [392, 523, 784], stop: [784, 523, 392], join: [523, 784], leave: [659, 440] }
let audio: AudioContext | null = null
export function blip(which: keyof typeof TONES) {
  if (!usePings.getState().sound) return
  try {
    audio ??= new AudioContext()
    void audio.resume()
    TONES[which].forEach((hz, i) => {
      const at = audio!.currentTime + 0.02 + i * 0.085, o = audio!.createOscillator(), g = audio!.createGain()
      o.type = 'sine'; o.frequency.value = hz
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.09, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, at + 0.2)
      o.connect(g).connect(audio!.destination); o.start(at); o.stop(at + 0.22)
    })
  } catch { /* no sound here */ }
}
