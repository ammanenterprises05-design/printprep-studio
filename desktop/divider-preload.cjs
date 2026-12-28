const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dividerBridge', {
  startDrag: () => ipcRenderer.send('divider:drag-start'),
  dragMove: (clientX) => ipcRenderer.send('divider:drag-move', clientX),
  endDrag: () => ipcRenderer.send('divider:drag-end'),
  resetSplit: () => ipcRenderer.send('divider:reset'),
  onState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('divider:state', listener);
    return () => ipcRenderer.removeListener('divider:state', listener);
  },
});
