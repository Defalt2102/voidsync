/* Plays what's streamed on Discord: a webcam as the picture, and as the sound another device, the PC's, or both. Nobody sees or hears this page itself. */
/** The device with that name. Without one nothing may be opened: asking for an unknown one gives the usual microphone, which nobody meant to share. */
const find = async (kind, name) => {
  const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === kind), it = all.find(d => d.label === name && !['default', 'communications'].includes(d.deviceId))
  if (!it?.deviceId) throw new Error(`${name} isn’t among ${JSON.stringify(all.map(d => d.label))}`)
  return it.deviceId
}
const plain = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
let all = null
const ways = {}
/** The PC's sound and the second device each have a way of their own into the stream, to be louder or quieter. `sound` is for tests. */
function way(of) {
  all ??= window.sound = new AudioContext({ latencyHint: 'interactive' })
  if (!ways[of]) { ways[of] = all.createGain(); ways[of].connect(all.destination) }
  return ways[of]
}
/** From 0 to 1. Ears don't hear in even steps, so neither does this. Without a jump, which would click. */
window.level = (of, v) => way(of).gain.setTargetAtTime(v * v, all.currentTime, .015)
/** As sharp as this page is on this screen, and no sharper: more would be thrown away again. */
const sharp = (n, most) => ({ ideal: Math.min(most, Math.round(n * devicePixelRatio)) })
/** Plays it with the rest. `parts` is for tests. */
function join(stream, of) { const n = way(of).context.createMediaStreamSource(stream); n.connect(way(of)); (window.parts ??= []).push(n) }
/** The sound the program hands over next: that of the PC, or of one of VoidSync's pages. Its picture is only there because there has to be one. Without any sound device to play on, Windows may never answer. */
window.hear = async () => {
  const s = await Promise.race([navigator.mediaDevices.getDisplayMedia({ video: { width: 160, height: 90, frameRate: 1 }, audio: plain }), new Promise((_, no) => setTimeout(no, 4000, new Error('The sound didn’t come.')))])
  for (const t of s.getVideoTracks()) t.stop()
  if (!s.getAudioTracks().length) return false
  join(new MediaStream(s.getAudioTracks()), 'sound'); return true
}
window.play = async ({ cam, device, too, loud }) => {
  if (device || too) for (const of in loud) way(of).gain.value = loud[of] ** 2
  const said = { cam: false, device: false, too: false }, no = e => { said.why = said.why ? `${said.why} ${e.message}` : e.message }
  if (cam) try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: await find('videoinput', cam) }, width: sharp(1280, 1920), height: sharp(720, 1080), frameRate: { ideal: 30 } } }), v = document.getElementById('cam')
    v.srcObject = s; await v.play(); said.cam = true
  } catch (e) { no(e) }
  if (device) try { join(await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: await find('audioinput', device) }, channelCount: { ideal: 2 }, ...plain } }), 'device'); said.device = true } catch (e) { no(e) }
  if (too) try { said.too = await hear() } catch (e) { no(e) }
  return said
}
