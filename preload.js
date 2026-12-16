const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('cs', {
  get: () => ipcRenderer.invoke('get'),
  save: cfg => ipcRenderer.invoke('save', cfg),
  importConfig: file => ipcRenderer.invoke('import', file),
  exportConfig: () => ipcRenderer.invoke('export'),
  restart: () => ipcRenderer.invoke('restart'),
  reviewAction: (id, a) => ipcRenderer.invoke('reviewAction', id, a),
  reviewReply: (id, text) => ipcRenderer.invoke('reviewReply', id, text),
  askAction: (id, a, text) => ipcRenderer.invoke('askAction', id, a, text),
  setHide: h => ipcRenderer.invoke('setHide', h),
  onCfg: cb => ipcRenderer.on('cfg', (_e, c) => cb(c)),
  open: url => ipcRenderer.invoke('open', url),
  openData: () => ipcRenderer.invoke('openData'),
  win: a => ipcRenderer.invoke('win', a),
  installUpdate: () => ipcRenderer.invoke('installUpdate'),
  postponeUpdate: () => ipcRenderer.invoke('postponeUpdate'),
  checkUpdate: () => ipcRenderer.invoke('checkUpdate'),
  pathOf: file => (webUtils && webUtils.getPathForFile ? webUtils.getPathForFile(file) : file.path),
  onState: cb => ipcRenderer.on('state', (_e, s) => cb(s)),
  onLog: cb => ipcRenderer.on('log', (_e, l) => cb(l)),
});
