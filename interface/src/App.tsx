import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import "./App.css";
import { generateOfflineReply } from "./localModel";
type Msg = { role: "jarvis" | "toi"; text: string };
type AiMode = "pc" | "offline";
type IconName = "assistant" | "plus" | "folder" | "browser" | "plane" | "send" | "settings";

const API_URL_STORAGE_KEY = "jarvis.apiUrl";
const API_TOKEN_STORAGE_KEY = "jarvis.apiToken";
const AI_MODE_STORAGE_KEY = "jarvis.aiMode";

function getDefaultApiUrl() {
  if (window.location.port === "5173" || window.location.port === "4173") {
    return "http://127.0.0.1:5000";
  }
  if (window.location.hostname === "localhost" && !window.location.port) {
    return "";
  }
  return window.location.origin;
}

function getStoredValue(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {name === "assistant" && (
        <>
          <path d="M12 3v2" />
          <path d="M8 5h8a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4Z" />
          <path d="M8.5 11h.01M15.5 11h.01M9 15h6" />
        </>
      )}
      {name === "plus" && <path d="M12 5v14M5 12h14" />}
      {name === "settings" && (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="m19.4 15 .1.1a1.7 1.7 0 1 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 1 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 1 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 1 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 1 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V4a1.7 1.7 0 1 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 1 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 1 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" />
        </>
      )}
      {name === "folder" && <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />}
      {name === "browser" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M3.5 9h17M9 3.5c2.4 2.4 3.2 5.2 3.2 8.5S11.4 18.1 9 20.5M14.5 3.8c-1.6 2-2.4 4.7-2.4 8.2s.8 6.2 2.4 8.2" />
        </>
      )}
      {name === "plane" && <path d="m21 3-7.2 18-3.7-7.1L3 10.2 21 3Zm0 0L10.1 13.9" />}
      {name === "send" && <path d="M5 12h13M12 5l7 7-7 7" />}
    </svg>
  );
}

export default function App() {
  const [messages, setMessages] = useState<Msg[]>([{ role: "jarvis", text: "À votre service, Monsieur." }]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [online, setOnline] = useState(false);
  const [apiUrl, setApiUrl] = useState(() => getStoredValue(API_URL_STORAGE_KEY, getDefaultApiUrl()));
  const [apiToken, setApiToken] = useState(() => getStoredValue(API_TOKEN_STORAGE_KEY, ""));
  const [aiMode, setAiMode] = useState<AiMode>(() => getStoredValue(AI_MODE_STORAGE_KEY, getDefaultApiUrl() ? "pc" : "offline") as AiMode);
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [serverDraft, setServerDraft] = useState(apiUrl);
  const [tokenDraft, setTokenDraft] = useState(apiToken);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!apiUrl || aiMode !== "pc") return;
    const refreshStatus = async () => {
      try {
        const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : undefined;
        const response = await fetch(`${apiUrl}/api/status`, { headers });
        if (!response.ok) throw new Error("Status request failed");
        const data = await response.json();
        setOnline(Boolean(data.online));
      } catch {
        setOnline(false);
      }
    };
    refreshStatus();
    const interval = window.setInterval(refreshStatus, 15000);
    return () => window.clearInterval(interval);
  }, [apiUrl, apiToken, aiMode]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function envoyer(event?: FormEvent) {
    event?.preventDefault();
    const q = input.trim();
    if (!q || loading) return;
    setMessages(m => [...m, { role: "toi", text: q }]);
    setInput("");
    setLoading(true);
    setModelProgress(null);
    try {
      if (aiMode === "offline") {
        const reply = await generateOfflineReply(q, setModelProgress);
        setMessages(m => [...m, { role: "jarvis", text: reply }]);
        return;
      }
      if (!apiUrl) throw new Error("Configure d'abord l'adresse du serveur Jarvis.");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (apiToken) headers.Authorization = `Bearer ${apiToken}`;
      const res = await fetch(`${apiUrl}/api/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({ message: q }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setMessages(m => [...m, { role: "jarvis", text: data.reply }]);
    } catch (error) {
      const reply = aiMode === "offline"
        ? `Le modèle hors ligne n'a pas pu démarrer : ${error instanceof Error ? error.message : "erreur inconnue"}. Vérifie la connexion pour le premier téléchargement et l'espace disponible.`
        : apiUrl
          ? "Monsieur, le serveur Jarvis ne répond pas ou la clé d'accès est invalide."
          : "Monsieur, configure l'adresse du PC dans les paramètres de connexion.";
      setMessages(m => [...m, { role: "jarvis", text: reply }]);
    } finally {
      setLoading(false);
      setModelProgress(null);
    }
  }

  function choisirMode(mode: AiMode) {
    setAiMode(mode);
    setOnline(false);
    try {
      localStorage.setItem(AI_MODE_STORAGE_KEY, mode);
    } catch {
      setMessages(m => [...m, { role: "jarvis", text: "Impossible de mémoriser le mode choisi sur cet appareil." }]);
    }
  }

  async function lancer(action: "files" | "firefox" | "telegram") {
    try {
      if (!apiUrl) throw new Error("Adresse du serveur absente.");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (apiToken) headers.Authorization = `Bearer ${apiToken}`;
      const response = await fetch(`${apiUrl}/api/action`, {
        method: "POST",
        headers,
        body: JSON.stringify({ action }),
      });
      if (!response.ok) throw new Error("Action refusée.");
    } catch {
      setMessages(m => [...m, { role: "jarvis", text: "Monsieur, vérifie l'adresse du PC et la clé d'accès." }]);
    }
  }

  function enregistrerConnexion(event: FormEvent) {
    event.preventDefault();
    const trimmedUrl = serverDraft.trim().replace(/\/+$/, "");
    const normalizedUrl = trimmedUrl && /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : trimmedUrl ? `http://${trimmedUrl}` : "";
    const trimmedToken = tokenDraft.trim();
    setApiUrl(normalizedUrl);
    setApiToken(trimmedToken);
    setOnline(false);
    try {
      localStorage.setItem(API_URL_STORAGE_KEY, normalizedUrl);
      localStorage.setItem(API_TOKEN_STORAGE_KEY, trimmedToken);
    } catch {
      setMessages(m => [...m, { role: "jarvis", text: "Impossible de mémoriser les paramètres sur cet appareil." }]);
    }
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="logo"><Icon name="assistant" /> JARVIS <span>VOKYVO</span></div>
        <div className="core"><div className="ring"></div><div className="ring2"></div><div className="center">J</div></div>
        <p className="subtitle">Assistant personnel d'Aron<br/>Créateur de Vokyvo</p>
        <div className="mode-toggle" role="group" aria-label="Mode de réponse">
          <button type="button" className={aiMode === "pc" ? "selected" : ""} onClick={() => choisirMode("pc")}>PC / Wi-Fi</button>
          <button type="button" className={aiMode === "offline" ? "selected" : ""} onClick={() => choisirMode("offline")}>Hors ligne</button>
        </div>
        {aiMode === "offline" && <p className="mode-hint">Premier usage : téléchargement du modèle (environ 1,2 Go).</p>}
        <div className="side-btns">
          <button onClick={() => setMessages([{ role: "jarvis", text: "Nouvelle discussion prête, Monsieur." }])}><Icon name="plus" /> Nouvelle discussion</button>
          <button onClick={() => lancer("files")}><Icon name="folder" /> Fichiers</button>
          <button onClick={() => lancer("firefox")}><Icon name="browser" /> Firefox</button>
          <button onClick={() => lancer("telegram")}><Icon name="plane" /> Telegram</button>
        </div>
        <details className="connection-settings">
          <summary><Icon name="settings" /> Connexion du PC</summary>
          <form onSubmit={enregistrerConnexion}>
            <label htmlFor="jarvis-server">Adresse du serveur</label>
            <input id="jarvis-server" value={serverDraft} onChange={event => setServerDraft(event.target.value)} placeholder="http://192.168.1.20:5000" />
            <label htmlFor="jarvis-token">Clé d'accès Wi-Fi</label>
            <input id="jarvis-token" type="password" autoComplete="new-password" value={tokenDraft} onChange={event => setTokenDraft(event.target.value)} placeholder="Facultative sur ce PC" />
            <button type="submit">Enregistrer</button>
          </form>
        </details>
        <div className="version">v2.1 • Offline • TSX</div>
      </aside>

      <main className="main">
        <header>
          <div><h1>Bonsoir, Monsieur.</h1><p>Que puis-je faire pour Vokyvo ?</p></div>
          <div className={`status ${aiMode === "offline" || online ? "" : "offline"}`}><span className="dot" /> {aiMode === "offline" ? "MODE LOCAL" : online ? "PC CONNECTÉ" : "PC HORS LIGNE"}</div>
        </header>
        <div className="chat">
          {messages.map((m,i)=>(
            <div key={i} className={`msg ${m.role}`}><b>{m.role==="jarvis" ? "JARVIS" : "TOI"}</b><p>{m.text}</p></div>
          ))}
          {loading && <div className="msg jarvis"><p><span className="typing">● ● ●</span> {aiMode === "offline" ? modelProgress === null ? "Préparation du modèle local..." : `Téléchargement du modèle : ${modelProgress}%` : "Jarvis réfléchit..."}</p></div>}
          <div ref={chatEndRef} />
        </div>
        <form className="input-box" onSubmit={envoyer}>
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Demande à Jarvis..."
            aria-label="Message à Jarvis"
            disabled={loading}
          />
          <button type="submit" disabled={loading || !input.trim()}>
            <span>{loading ? "Envoi..." : "Envoyer"}</span>
            <Icon name="send" />
          </button>
        </form>
      </main>
    </div>
  );
}
