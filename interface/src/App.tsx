import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import "./App.css";
type Msg = { role: "jarvis" | "toi"; text: string };
type IconName = "assistant" | "plus" | "folder" | "browser" | "plane" | "send";

const API_URL = "http://127.0.0.1:5000";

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
  const [messages, setMessages] = useState<Msg[]>([{ role: "jarvis", text: "En ligne, Monsieur. Interface modernisée, 100% offline." }]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [online, setOnline] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refreshStatus = async () => {
      try {
        const response = await fetch(`${API_URL}/api/status`);
        const data = await response.json();
        setOnline(Boolean(data.online));
      } catch {
        setOnline(false);
      }
    };
    refreshStatus();
    const interval = window.setInterval(refreshStatus, 15000);
    return () => window.clearInterval(interval);
  }, []);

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
    try {
      const res = await fetch(`${API_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: q }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setMessages(m => [...m, { role: "jarvis", text: data.reply }]);
    } catch {
      setMessages(m => [...m, { role: "jarvis", text: "Monsieur, le serveur Jarvis ne répond pas." }]);
    } finally {
      setLoading(false);
    }
  }

  async function lancer(action: "files" | "firefox" | "telegram") {
    try {
      await fetch(`${API_URL}/api/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
    } catch {
      setMessages(m => [...m, { role: "jarvis", text: "Monsieur, je n'arrive pas à contacter le serveur." }]);
    }
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="logo"><Icon name="assistant" /> JARVIS <span>VOKYVO</span></div>
        <div className="core"><div className="ring"></div><div className="ring2"></div><div className="center">J</div></div>
        <p className="subtitle">Assistant personnel d'Aron<br/>Créateur de Vokyvo</p>
        <div className="side-btns">
          <button onClick={() => setMessages([{ role: "jarvis", text: "Nouvelle discussion prête, Monsieur." }])}><Icon name="plus" /> Nouvelle discussion</button>
          <button onClick={() => lancer("files")}><Icon name="folder" /> Fichiers</button>
          <button onClick={() => lancer("firefox")}><Icon name="browser" /> Firefox</button>
          <button onClick={() => lancer("telegram")}><Icon name="plane" /> Telegram</button>
        </div>
        <div className="version">v2.1 • Offline • TSX</div>
      </aside>

      <main className="main">
        <header>
          <div><h1>Bonsoir, Monsieur.</h1><p>Que puis-je faire pour Vokyvo ?</p></div>
          <div className={`status ${online ? "" : "offline"}`}><span className="dot" /> {online ? "EN LIGNE" : "HORS LIGNE"}</div>
        </header>
        <div className="chat">
          {messages.map((m,i)=>(
            <div key={i} className={`msg ${m.role}`}><b>{m.role==="jarvis" ? "JARVIS" : "TOI"}</b><p>{m.text}</p></div>
          ))}
          {loading && <div className="msg jarvis"><p><span className="typing">● ● ●</span> Jarvis réfléchit...</p></div>}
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
