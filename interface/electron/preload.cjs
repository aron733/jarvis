const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("jarvisSecureStorage", {
  hasGroqKey: () => ipcRenderer.invoke("jarvis:groq-key:has"),
  saveGroqKey: key => ipcRenderer.invoke("jarvis:groq-key:save", key),
  deleteGroqKey: () => ipcRenderer.invoke("jarvis:groq-key:delete"),
  askGroq: message => ipcRenderer.invoke("jarvis:groq:chat", message),
});
