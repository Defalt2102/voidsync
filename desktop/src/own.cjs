/** For the program's own pages only: settings, and asking for the address. */
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('program', {
  get: () => ipcRenderer.invoke('own:get'),
  set: what => ipcRenderer.invoke('own:set', what),
  home: address => ipcRenderer.invoke('own:home', address),
  setup: () => ipcRenderer.invoke('own:setup'),
  forget: () => ipcRenderer.invoke('own:forget'),
  // The dark screen for a note, and the clipboard shelf.
  note: text => ipcRenderer.invoke('own:note', text),
  done: () => ipcRenderer.send('own:done'),
  clip: (what, id) => ipcRenderer.invoke('own:clip', what, id),
  dragClip: id => ipcRenderer.send('own:drag', id),
  // At once, as a drag only takes text while it begins.
  wholeClip: id => ipcRenderer.sendSync('own:whole', id),
  // What to stream: windows and screens, and which one it is.
  sources: () => ipcRenderer.invoke('own:sources'),
  pick: what => ipcRenderer.send('own:pick', what),
  onClips: f => ipcRenderer.on('clips', (_e, s) => f(s)),
})
