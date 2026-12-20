const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopApi', {
  sendSms: (payload) => ipcRenderer.invoke('send-sms', payload),
});
