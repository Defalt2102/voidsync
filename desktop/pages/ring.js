/* Exists for a few seconds: plays the sound of a message while VoidSync itself isn't loaded, and makes faces into something Windows can show. */
window.ring = () => { const a = new Audio('../built/message.wav'); return a.play().then(() => true, () => false) }
window.face = async url => {
  const i = new Image()
  i.src = url
  await i.decode()
  const c = document.createElement('canvas'), g = c.getContext('2d'), s = Math.min(i.naturalWidth, i.naturalHeight)
  c.width = c.height = 128
  g.drawImage(i, (i.naturalWidth - s) / 2, (i.naturalHeight - s) / 2, s, s, 0, 0, 128, 128)
  return c.toDataURL()
}
