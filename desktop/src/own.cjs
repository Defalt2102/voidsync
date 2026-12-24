/** For the program's own pages only: settings, and asking for the address. */
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('program', {
  get: () => ipcRenderer.invoke('own:get'),
  set: what => ipcRenderer.invoke('own:set', what),
  home: address => ipcRenderer.invoke('own:home', address),
  setup: () => ipcRenderer.invoke('own:setup'),
  forget: () => ipcRenderer.invoke('own:forget'),
})
