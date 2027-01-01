/** For the program's own pages in the window: the button, the rift, the edge and the place to drop pictures. */
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('program', {
  /** `side`: as a column on the right. */
  toggle: side => ipcRenderer.send('toggle', side === true),
  near: () => ipcRenderer.send('near'),
  /** Held long enough: which drawing opens it. */
  choose: () => ipcRenderer.send('choose'),
  chosen: kind => ipcRenderer.send('chosen', String(kind)),
  onChoose: f => ipcRenderer.on('choose', (_e, o) => f(o)),
  onEffect: f => ipcRenderer.on('effect', (_e, kind) => f(kind)),
  onButton: f => ipcRenderer.on('button', (_e, s) => f(s)),
  /** The button covers its place, so the marks there can go. */
  veiled: () => ipcRenderer.send('veiled'),
  /** The dock: pins a block beside Discord or puts it away, its menu, and choosing which blocks are in it. */
  dock: id => ipcRenderer.send('dock', String(id)),
  dockMenu: id => ipcRenderer.send('dock-menu', String(id)),
  dockChoose: () => ipcRenderer.send('dock-choose'),
  dockSet: ids => ipcRenderer.send('dock-set', ids.map(String)),
  onDock: f => ipcRenderer.on('dock', (_e, o) => f(o)),
  /** The line between Discord and the block beside it is dragged. */
  pane: done => ipcRenderer.send('pane', done),
  onPane: f => ipcRenderer.on('pane', (_e, there) => f(there)),
  rift: (what, took) => ipcRenderer.send('rift', what, took),
  onRift: f => ipcRenderer.on('rift', (_e, o) => f(o)),
  onRiftOver: f => ipcRenderer.on('rift-over', () => f()),
  onCalm: f => ipcRenderer.on('calm', (_e, on, still, turned) => f(on, still, turned)),
  bar: what => ipcRenderer.send('bar', what),
  onBar: f => ipcRenderer.on('bar', (_e, s) => f(s)),
  /** The sound of a stream on Discord: which part, how loud from 0 to 100, whether it's muted, and whether to remember it. */
  live: (of, v, off, done) => ipcRenderer.send('live', String(of), Number(v), off === true, done === true),
  onLive: f => ipcRenderer.on('live', (_e, s) => f(s)),
  edge: done => ipcRenderer.send('edge', done),
  drop: what => ipcRenderer.send('drop', what),
  onDrop: f => ipcRenderer.on('drop', (_e, s) => f(s)),
})
