import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { NexusServer } from '@ai-nexus/core';

let mainWindow: BrowserWindow | null = null;
let nexusServer: NexusServer | null = null;

function resolveUiDistDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'ui');
  }
  return path.resolve(__dirname, '../../ui/dist');
}

async function createWindow(): Promise<void> {
  const initialDir = fs.existsSync(process.cwd()) ? process.cwd() : os.homedir();
  nexusServer = new NexusServer(initialDir, {
    uiDistDir: resolveUiDistDir(),
  });

  let serverUrl = 'http://127.0.0.1:4310';
  for (let port = 4310; port < 4330; port++) {
    try {
      const started = await nexusServer.start(port);
      serverUrl = started.url;
      break;
    } catch {
      // Try next port if busy
    }
  }

  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#141210',
    title: 'AI Nexus — Multi-IA · Graphe AST · Skills',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  await mainWindow.loadURL(serverUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('nexus:pick-folder', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
    title: 'Choisir un dossier de projet',
  });
  return result.canceled ? null : result.filePaths[0] ?? null;
});

app.whenReady().then(createWindow);

app.on('window-all-closed', async () => {
  if (nexusServer) {
    await nexusServer.stop();
    nexusServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});
