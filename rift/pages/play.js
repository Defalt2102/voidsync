/* Plays what's streamed on Discord: a webcam as the picture, and a sound device, with the PC's sound if that's wanted too. Nobody sees or hears this page itself. */
const find = async (kind, name) => (await navigator.mediaDevices.enumerateDevices()).find(d => d.kind === kind && d.label === name && !['default', 'communications'].includes(d.deviceId))?.deviceId
const plain = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
window.play = async ({ cam, device, too }) => {
  const said = { cam: false, device: false, too: false }
  if (cam) try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: await find('videoinput', cam) }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } }), v = document.getElementById('cam')
    v.srcObject = s; await v.play(); said.cam = true
  } catch (e) { said.why = e.message }
  if (!device) return said
  // Also looked at by the tests.
  const all = window.sound = new AudioContext({ latencyHint: 'interactive' }), join = s => { const n = all.createMediaStreamSource(s); n.connect(all.destination); (window.parts ??= []).push(n) }
  try { join(await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: await find('audioinput', device) }, channelCount: { ideal: 2 }, ...plain } })); said.device = true } catch (e) { said.why = e.message }
  // Without any sound device to play on, Windows may never answer.
  if (too) try {
    const s = await Promise.race([navigator.mediaDevices.getDisplayMedia({ video: { width: 160, height: 90, frameRate: 1 }, audio: plain }), new Promise((_, no) => setTimeout(no, 4000, new Error('The PC’s sound didn’t come.')))])
    if (s.getAudioTracks().length) { join(new MediaStream(s.getAudioTracks())); said.too = true }
  } catch (e) { said.why = e.message }
  return said
}
