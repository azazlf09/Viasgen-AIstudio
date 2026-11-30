const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('api', { request: (method, route, body) => ipcRenderer.invoke('studio:request', method, route, body), chooseDirectory: current => ipcRenderer.invoke('studio:choose-directory',current), desktop: true })
