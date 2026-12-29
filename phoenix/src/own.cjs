/** For the program's own pages only. */
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('program', {
  get: () => ipcRenderer.invoke('own:get'),
  home: address => ipcRenderer.invoke('own:home', address),
  toggle: () => ipcRenderer.send('own:toggle'),
  browser: () => ipcRenderer.send('own:browser'),
  drag: () => ipcRenderer.send('own:drag'),
  drop: () => ipcRenderer.send('own:drop'),
  onState: f => ipcRenderer.on('state', (_e, s) => f(s)),
})
