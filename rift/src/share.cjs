/** For the page that asks what to stream, see share.js. */
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('program', {
  about: () => ipcRenderer.invoke('share:about'),
  list: () => ipcRenderer.invoke('share:list'),
  done: what => ipcRenderer.send('share:done', what),
})
