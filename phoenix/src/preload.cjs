/** VoidSync tells browsers how much is unread. Here the button in Phoenix shows it. */
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.executeInMainWorld({
  func: tell => { navigator.setAppBadge = async n => tell(n ?? 1); navigator.clearAppBadge = async () => tell(0) },
  args: [n => ipcRenderer.send('unread', Number(n) || 0)],
})
if (location.protocol === 'file:') contextBridge.exposeInMainWorld('program', { browser: () => ipcRenderer.send('own:browser') })
