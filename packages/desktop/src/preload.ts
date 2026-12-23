import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('nexusDesktop', {
  pickFolder: () => ipcRenderer.invoke('nexus:pick-folder') as Promise<string | null>,
});
