const path = require("node:path");
const { spawn } = require("node:child_process");
const net = require("node:net");
const { app, BrowserWindow, dialog, session } = require("electron");

let backend;

function findAvailablePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function getBackendPath() {
  const executable = process.platform === "win32" ? "jarvis-backend.exe" : "jarvis-backend";
  return app.isPackaged
    ? path.join(process.resourcesPath, "backend", executable)
    : path.resolve(__dirname, "../../dist", executable);
}

async function waitForBackend(port) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (backend?.exitCode !== null && backend?.exitCode !== undefined) {
      throw new Error("Le serveur Jarvis s'est arrêté au démarrage.");
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) return;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  throw new Error("Le serveur Jarvis ne répond pas sur le port 5000.");
}

async function createWindow() {
  const port = process.env.JARVIS_LAN === "1"
    ? Number(process.env.JARVIS_PORT || 5000)
    : await findAvailablePort();
  const webPath = app.isPackaged
    ? path.join(process.resourcesPath, "web")
    : path.resolve(__dirname, "../dist");
  backend = spawn(getBackendPath(), [], {
    env: {
      ...process.env,
      JARVIS_PORT: String(port),
      JARVIS_WEB_DIST: webPath,
      JARVIS_DATA_DIR: app.getPath("userData"),
    },
    stdio: "ignore",
    windowsHide: true,
  });

  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 360,
    minHeight: 560,
    backgroundColor: "#05060f",
    icon: path.join(__dirname, "assets", process.platform === "win32" ? "jarvis.ico" : "jarvis.png"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  try {
    await waitForBackend(port);
    await window.loadURL(`http://127.0.0.1:${port}`);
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

app.whenReady().then(() => {
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, origin) => (
    permission === "media" && origin.startsWith("http://127.0.0.1:")
  ));
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const isLocalApp = webContents.getURL().startsWith("http://127.0.0.1:");
    const requestsAudio = details?.mediaTypes?.includes("audio") ?? false;
    callback(isLocalApp && permission === "media" && requestsAudio);
  });
  return createWindow();
});
app.on("before-quit", () => backend?.kill());
