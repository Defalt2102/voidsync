/** For the windows over all screens and the button that leads back from there. */
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('everywhere', {
  say: (what, more) => ipcRenderer.send('everywhere', what, more),
  on: (what, f) => ipcRenderer.on(what, (_e, x) => f(x)),
})
