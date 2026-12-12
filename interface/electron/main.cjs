const path = require("node:path");
const fs = require("node:fs/promises");
const { spawn } = require("node:child_process");
const net = require("node:net");
const { app, BrowserWindow, dialog, ipcMain, safeStorage, session } = require("electron");

let backend;
let appOrigin;
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "openai/gpt-oss-20b";

function isAppOrigin(url) {
  try {
    return new URL(url).origin === appOrigin;
  } catch {
    return false;
  }
}

function isTrustedAppFrame(event) {
  return isAppOrigin(event.senderFrame?.url ?? "");
}

function getGroqKeyPath() {
  return path.join(app.getPath("userData"), "groq-api-key.enc");
}

async function loadGroqApiKey() {
  if (!safeStorage.isEncryptionAvailable() || safeStorage.getSelectedStorageBackend() === "basic_text") return null;
  try {
    const encrypted = await fs.readFile(getGroqKeyPath());
    return safeStorage.decryptString(encrypted);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

ipcMain.handle("jarvis:groq-key:has", async event => {
  if (!isTrustedAppFrame(event)) throw new Error("Origine non autorisée.");
  return Boolean(await loadGroqApiKey());
});

ipcMain.handle("jarvis:groq-key:save", async (event, key) => {
  if (!isTrustedAppFrame(event)) throw new Error("Origine non autorisée.");
  if (typeof key !== "string" || !key.startsWith("gsk_") || key.length > 256) {
    throw new Error("La clé Groq semble invalide.");
  }
  if (!safeStorage.isEncryptionAvailable() || safeStorage.getSelectedStorageBackend() === "basic_text") {
    return { stored: false };
  }
  await fs.mkdir(app.getPath("userData"), { recursive: true });
  await fs.writeFile(getGroqKeyPath(), safeStorage.encryptString(key), { mode: 0o600 });
  return { stored: true };
});

ipcMain.handle("jarvis:groq-key:delete", async event => {
  if (!isTrustedAppFrame(event)) throw new Error("Origine non autorisée.");
  await fs.rm(getGroqKeyPath(), { force: true });
});

ipcMain.handle("jarvis:groq:chat", async (event, message) => {
  if (!isTrustedAppFrame(event)) throw new Error("Origine non autorisée.");
  if (typeof message !== "string" || !message.trim() || message.length > 12000) {
    throw new Error("Le message est vide ou trop long.");
  }
  const apiKey = await loadGroqApiKey();
  if (!apiKey) throw new Error("Enregistre une clé Groq dans les paramètres.");

  const response = await fetch(GROQ_CHAT_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        {
          role: "system",
          content: "Tu es Jarvis, l'assistant personnel d'Aron. Réponds en français, clairement et avec bienveillance. Pour les demandes d'ouverture d'applications, confirme simplement l'action.",
        },
        { role: "user", content: message.trim() },
      ],
      max_completion_tokens: 500,
      temperature: 0.6,
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error("La clé Groq est refusée. Vérifie-la ou crée une nouvelle clé.");
  }
  if (response.status === 429) {
    throw new Error("Limite Groq atteinte. Vérifie ton quota et réessaie plus tard.");
  }
  if (!response.ok) throw new Error(`Groq a refusé la demande (HTTP ${response.status}).`);
  const data = await response.json();
  const reply = data.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) throw new Error("Groq n'a pas renvoyé de réponse.");
  return reply.trim();
});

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
  appOrigin = `http://127.0.0.1:${port}`;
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
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
    },
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!isAppOrigin(url)) event.preventDefault();
  });

  try {
    await waitForBackend(port);
    await window.loadURL(appOrigin);
  } catch (error) {
    await dialog.showMessageBox(window, {
      type: "error",
      title: "Jarvis",
      message: error.message,
      detail: "Vérifie que le port local est libre et qu'une connexion Internet est disponible pour Groq.",
    });
    app.quit();
  }
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, origin) => (
    permission === "media" && isAppOrigin(origin)
  ));
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const isLocalApp = isAppOrigin(webContents.getURL());
    const requestsAudio = details?.mediaTypes?.includes("audio") ?? false;
    callback(isLocalApp && permission === "media" && requestsAudio);
  });
  return createWindow();
});
app.on("before-quit", () => backend?.kill());
