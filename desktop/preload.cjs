const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('printprepDesktop', {
  isDesktop: true,
  appVersion: '1.4.6',
  onIncomingDownloadStart: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('printprep:incoming-download-start', listener);
    return () => ipcRenderer.removeListener('printprep:incoming-download-start', listener);
  },
  onIncomingFile: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('printprep:incoming-file', listener);
    return () => ipcRenderer.removeListener('printprep:incoming-file', listener);
  },
  toggleWhatsApp: (show) => ipcRenderer.invoke('printprep:toggle-whatsapp', show),
  getWhatsAppVisible: () => ipcRenderer.invoke('printprep:get-whatsapp-visible'),
  setSplitRatio: (ratio) => ipcRenderer.invoke('printprep:set-split-ratio', ratio),
  onWhatsAppVisibilityChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, visible) => callback(Boolean(visible));
    ipcRenderer.on('printprep:whatsapp-visibility', listener);
    return () => ipcRenderer.removeListener('printprep:whatsapp-visibility', listener);
  },
  listPrinters: () => ipcRenderer.invoke('printprep:list-printers'),
  printToDevice: (options) => ipcRenderer.invoke('printprep:print-to-device', options),
  convertWordToPdf: (payload) => ipcRenderer.invoke('printprep:convert-word-to-pdf', payload),
  openWordFile: (payload) => ipcRenderer.invoke('printprep:open-word-file', payload),
  openPdfExternal: (payload) => ipcRenderer.invoke('printprep:open-pdf-external', payload),
  getDownloadsPath: () => ipcRenderer.invoke('printprep:get-downloads-path'),
  grabWhatsAppChatFiles: () => ipcRenderer.invoke('printprep:grab-whatsapp-chat-files'),
  setWhatsAppAutoGrab: (enabled) => ipcRenderer.invoke('printprep:set-whatsapp-auto-grab', Boolean(enabled)),
  onWhatsAppAutoStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('printprep:wa-auto-status', listener);
    return () => ipcRenderer.removeListener('printprep:wa-auto-status', listener);
  },
  getAppUrl: () => ipcRenderer.invoke('printprep:get-app-url'),
  saveAndLoadAppUrl: (url) => ipcRenderer.invoke('printprep:save-app-url', url),
  retryAppUrl: () => ipcRenderer.invoke('printprep:retry-app-url'),
});
