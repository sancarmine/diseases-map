// Exposes a native "Save as" to the web app (used by 지도 다운로드).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  saveFile: (suggestedName, description, ext, bytes) =>
    ipcRenderer.invoke('save-file', { suggestedName, description, ext, bytes }),
});
