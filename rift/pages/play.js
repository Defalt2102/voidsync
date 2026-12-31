/* Plays what's streamed on Discord: a webcam as the picture, and as the sound another device, the PC's, or both. Nobody sees or hears this page itself. */
/** The device with that name. Without one nothing may be opened: asking for an unknown one gives the usual microphone, which nobody meant to share. */
const find = async (kind, name) => {
  const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === kind), it = all.find(d => d.label === name && !['default', 'communications'].includes(d.deviceId))
  if (!it?.deviceId) throw new Error(`${name} isn’t among ${JSON.stringify(all.map(d => d.label))}`)
  return it.deviceId
}
const plain = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
let all = null
/** Plays it with the rest. `sound` and `parts` are for tests. */
function join(stream) {
  all ??= window.sound = new AudioContext({ latencyHint: 'interactive' })
  const n = all.createMediaStreamSource(stream); n.connect(all.destination); (window.parts ??= []).push(n)
}
/** The sound the program hands over next: that of the PC, or of one of VoidSync's pages. Its picture is only there because there has to be one. Without any sound device to play on, Windows may never answer. */
window.hear = async () => {
  const s = await Promise.race([navigator.mediaDevices.getDisplayMedia({ video: { width: 160, height: 90, frameRate: 1 }, audio: plain }), new Promise((_, no) => setTimeout(no, 4000, new Error('The sound didn’t come.')))])
  for (const t of s.getVideoTracks()) t.stop()
  if (!s.getAudioTracks().length) return false
  join(new MediaStream(s.getAudioTracks())); return true
}
window.play = async ({ cam, device, too }) => {
  const said = { cam: false, device: false, too: false }, no = e => { said.why = said.why ? `${said.why} ${e.message}` : e.message }
  if (cam) try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: await find('videoinput', cam) }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } }), v = document.getElementById('cam')
    v.srcObject = s; await v.play(); said.cam = true
  } catch (e) { no(e) }
  if (device) try { join(await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: await find('audioinput', device) }, channelCount: { ideal: 2 }, ...plain } })); said.device = true } catch (e) { no(e) }
  if (too) try { said.too = await hear() } catch (e) { no(e) }
  return said
}
