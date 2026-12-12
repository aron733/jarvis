const path = require("node:path");
const { spawn } = require("node:child_process");
const { app, BrowserWindow, dialog } = require("electron");

let backend;

function getBackendPath() {
  const executable = process.platform === "win32" ? "jarvis-backend.exe" : "jarvis-backend";
  return app.isPackaged
    ? path.join(process.resourcesPath, "backend", executable)
    : path.resolve(__dirname, "../../dist", executable);
}

async function waitForBackend() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (backend?.exitCode !== null && backend?.exitCode !== undefined) {
      throw new Error("Le serveur Jarvis s'est arrêté au démarrage.");
    }
    try {
      const response = await fetch("http://127.0.0.1:5000/api/health");
      if (response.ok) return;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  throw new Error("Le serveur Jarvis ne répond pas sur le port 5000.");
}

async function createWindow() {
  const webPath = app.isPackaged
    ? path.join(process.resourcesPath, "web")
    : path.resolve(__dirname, "../dist");
  backend = spawn(getBackendPath(), [], {
    env: { ...process.env, JARVIS_WEB_DIST: webPath },
    stdio: "ignore",
    windowsHide: true,
  });

  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 360,
    minHeight: 560,
    backgroundColor: "#05060f",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  try {
    await waitForBackend();
    await window.loadURL("http://127.0.0.1:5000");
  } catch (error) {
    await dialog.showMessageBox(window, {
      type: "error",
      title: "Jarvis",
      message: error.message,
      detail: "Vérifie Ollama et assure-toi que le port 5000 est libre.",
    });
    app.quit();
  }
}

app.whenReady().then(createWindow);
app.on("before-quit", () => backend?.kill());
