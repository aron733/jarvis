import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import "./App.css";
import { Capacitor } from "@capacitor/core";
import { JarvisVoice } from "./voice";
import { prepareDesktopSpeechModel, speakDesktopReply, transcribeDesktopRecording } from "./desktopVoice";
import { askGroqWithApiKey } from "./groqApi";
import jarvisLogo from "./assets/branding/jarvis-logo.svg";
import jarvisMascot from "./assets/branding/jarvis-mascot.svg";
type Msg = { role: "jarvis" | "toi"; text: string };
type IconName = "plus" | "folder" | "browser" | "plane" | "send" | "settings" | "mic" | "stop" | "speaker";

const API_URL_STORAGE_KEY = "jarvis.apiUrl";
const API_TOKEN_STORAGE_KEY = "jarvis.apiToken";

declare global {
  interface Window {
    jarvisSecureStorage?: {
      hasGroqKey: () => Promise<boolean>;
      saveGroqKey: (key: string) => Promise<{ stored: boolean }>;
      deleteGroqKey: () => Promise<void>;
      askGroq: (message: string) => Promise<string>;
    };
  }
}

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
      {name === "mic" && <><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8" /></>}
      {name === "stop" && <><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 9h6v6H9z" /></>}
      {name === "speaker" && <><path d="M4 10v4h4l5 4V6l-5 4H4Z" /><path d="M17 9a5 5 0 0 1 0 6m2-9a9 9 0 0 1 0 12" /></>}
    </svg>
  );
}

export default function App() {
  const isAndroid = Capacitor.getPlatform() === "android";
  const isDesktopApp = window.navigator.userAgent.toLowerCase().includes("electron/");
  const voiceAvailable = isAndroid || isDesktopApp;
  const [messages, setMessages] = useState<Msg[]>([{ role: "jarvis", text: "À votre service, Monsieur." }]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [apiUrl, setApiUrl] = useState(() => getStoredValue(API_URL_STORAGE_KEY, getDefaultApiUrl()));
  const [apiToken, setApiToken] = useState(() => getStoredValue(API_TOKEN_STORAGE_KEY, ""));
  const [groqApiKey, setGroqApiKey] = useState("");
  const [groqKeyDraft, setGroqKeyDraft] = useState("");
  const [groqKeySaved, setGroqKeySaved] = useState(false);
  const groqConfigured = groqKeySaved || Boolean(groqApiKey);
  const [speechProgress, setSpeechProgress] = useState<number | null>(null);
  const [speechModelInstalled, setSpeechModelInstalled] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const [recording, setRecording] = useState(false);
  const [dictationStarting, setDictationStarting] = useState(false);
  const [wakeWordActive, setWakeWordActive] = useState(false);
  const [wakeWordStarting, setWakeWordStarting] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(() => getStoredValue("jarvis.speakReplies", "true") === "true");
  const [serverDraft, setServerDraft] = useState(apiUrl);
  const [tokenDraft, setTokenDraft] = useState(apiToken);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);
  const queuedVoiceRef = useRef<string | null>(null);
  const envoyerTexteRef = useRef<((rawText: string, fromVoice?: boolean) => Promise<void>) | undefined>(undefined);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const desktopStreamRef = useRef<MediaStream | null>(null);
  const desktopChunksRef = useRef<Blob[]>([]);
  const recordingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    window.jarvisSecureStorage?.hasGroqKey().then(hasKey => {
      if (active) setGroqKeySaved(hasKey);
    }).catch(error => {
      if (active) {
        setMessages(current => [...current, {
          role: "jarvis",
          text: `La clé Groq enregistrée n'a pas pu être lue : ${error instanceof Error ? error.message : "erreur inconnue"}.`,
        }]);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (!isAndroid) return;
    let active = true;
    const listeners: Array<{ remove: () => Promise<void> }> = [];
    async function setupVoice() {
      try {
        const [transcriptionListener, errorListener, progressListener] = await Promise.all([
          JarvisVoice.addListener("transcription", event => {
            if (event.isFinal) {
              setRecording(false);
              const envoyer = envoyerTexteRef.current;
              if (envoyer) void envoyer(event.text, true);
            }
          }),
          JarvisVoice.addListener("voiceError", event => {
            setRecording(false);
            setMessages(current => [...current, { role: "jarvis", text: event.message }]);
          }),
          JarvisVoice.addListener("speechModelProgress", event => setSpeechProgress(event.progress)),
        ]);
        if (!active) {
          await Promise.all([transcriptionListener.remove(), errorListener.remove(), progressListener.remove()]);
          return;
        }
        listeners.push(transcriptionListener, errorListener, progressListener);
        const status = await JarvisVoice.getSpeechModelStatus();
        if (!active) return;
        setSpeechModelInstalled(status.installed);
        setWakeWordActive(status.wakeWordActive);
        const pending = await JarvisVoice.getPendingVoiceCommand();
        const envoyer = envoyerTexteRef.current;
        if (pending.text && active && envoyer) void envoyer(pending.text, true);
      } catch (error) {
        if (active) {
          setMessages(current => [...current, {
            role: "jarvis",
            text: `Les fonctions vocales n'ont pas pu démarrer : ${error instanceof Error ? error.message : "erreur inconnue"}.`,
          }]);
        }
      }
    }
    void setupVoice();
    return () => {
      active = false;
      void Promise.all(listeners.map(listener => listener.remove()));
    };
  }, [isAndroid]);

  useEffect(() => {
    if (!isDesktopApp || !apiUrl) return;
    let active = true;
    fetch(`${apiUrl}/api/voice/model`, {
      headers: apiToken ? { Authorization: `Bearer ${apiToken}` } : undefined,
    }).then(async response => {
      const status = await response.json();
      if (!response.ok) throw new Error(status.error || "État du modèle vocal indisponible.");
      if (active) setSpeechModelInstalled(Boolean(status.installed));
    }).catch(() => {
      if (active) setSpeechModelInstalled(false);
    });
    return () => { active = false; };
  }, [apiUrl, apiToken, isDesktopApp]);

  useEffect(() => {
    try {
      localStorage.setItem("jarvis.speakReplies", String(speakReplies));
    } catch {
      setMessages(current => [...current, { role: "jarvis", text: "Impossible de mémoriser le réglage de réponse vocale." }]);
    }
  }, [speakReplies]);

  async function envoyerTexte(rawText: string, fromVoice = false) {
    const q = rawText.trim();
    if (!q) return;
    if (loadingRef.current) {
      if (fromVoice) queuedVoiceRef.current = q;
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    setMessages(m => [...m, { role: "toi", text: q }]);
    setInput("");
    try {
      let reply: string;
      if (isDesktopApp && groqKeySaved) {
        if (!window.jarvisSecureStorage) throw new Error("Le stockage sécurisé Groq est indisponible.");
        reply = await window.jarvisSecureStorage.askGroq(q);
      } else {
        if (!groqApiKey) throw new Error("Ajoute ta clé API Groq dans les paramètres avant de discuter.");
        reply = await askGroqWithApiKey(q, groqApiKey);
      }

      setMessages(m => [...m, { role: "jarvis", text: reply }]);
      await executerActionDemandee(q);
      if (voiceAvailable && (fromVoice || speakReplies)) {
        try {
          if (isAndroid) await JarvisVoice.speak({ text: reply });
          else await speakDesktopReply(reply, apiUrl, apiToken);
        } catch (error) {
          setMessages(m => [...m, {
            role: "jarvis",
            text: `La réponse est affichée, mais la lecture vocale a échoué : ${error instanceof Error ? error.message : "voix française indisponible"}.`,
          }]);
        }
      }
    } catch (error) {
      const reply = error instanceof Error && error.message !== "Failed to fetch"
          ? error.message
          : "Groq ne répond pas. Vérifie ta connexion Internet et ta clé API.";
      setMessages(m => [...m, { role: "jarvis", text: reply }]);
    } finally {
      loadingRef.current = false;
      setLoading(false);
      const queuedVoice = queuedVoiceRef.current;
      queuedVoiceRef.current = null;
      if (queuedVoice) window.setTimeout(() => void envoyerTexte(queuedVoice, true), 0);
    }
  }

  envoyerTexteRef.current = envoyerTexte;

  function envoyer(event?: FormEvent) {
    event?.preventDefault();
    void envoyerTexte(input);
  }

  async function finaliserDictéeBureau(blob: Blob) {
    setDictationStarting(true);
    try {
      const text = await transcribeDesktopRecording(blob, apiUrl, apiToken);
      if (!text) {
        setMessages(m => [...m, { role: "jarvis", text: "Je n'ai pas reconnu de parole dans cet enregistrement." }]);
        return;
      }
      await envoyerTexte(text, true);
    } catch (error) {
      setMessages(m => [...m, {
        role: "jarvis",
        text: `La transcription locale a échoué : ${error instanceof Error ? error.message : "erreur inconnue"}.`,
      }]);
    } finally {
      setDictationStarting(false);
      setSpeechProgress(null);
    }
  }

  async function toggleDictation() {
    if (!voiceAvailable) return;
    if (recording) {
      if (isDesktopApp) {
        if (mediaRecorderRef.current?.state === "recording") mediaRecorderRef.current.stop();
        return;
      }
      try {
        await JarvisVoice.stopDictation();
        setRecording(false);
      } catch (error) {
        setMessages(m => [...m, {
          role: "jarvis",
          text: `La dictée n'a pas pu s'arrêter : ${error instanceof Error ? error.message : "erreur inconnue"}.`,
        }]);
      }
      return;
    }
    setSpeechProgress(null);
    setSpeechError("");
    setDictationStarting(true);
    try {
      if (isAndroid) {
        setRecording(true);
        await JarvisVoice.startDictation();
        setSpeechModelInstalled(true);
      } else {
        if (!apiUrl) throw new Error("Le serveur local Jarvis n'est pas disponible.");
        await prepareDesktopSpeechModel(apiUrl, apiToken, (progress, error) => {
          setSpeechProgress(progress);
          if (error) setSpeechError(error);
        });
        setSpeechModelInstalled(true);
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        });
        desktopStreamRef.current = stream;
        const recorder = new MediaRecorder(stream);
        desktopChunksRef.current = [];
        let recordingFailed = false;
        recorder.ondataavailable = event => {
          if (event.data.size) desktopChunksRef.current.push(event.data);
        };
        recorder.onerror = () => {
          recordingFailed = true;
          if (recordingTimeoutRef.current !== null) {
            window.clearTimeout(recordingTimeoutRef.current);
            recordingTimeoutRef.current = null;
          }
          mediaRecorderRef.current = null;
          setRecording(false);
          stream.getTracks().forEach(track => track.stop());
          desktopStreamRef.current = null;
          setMessages(m => [...m, { role: "jarvis", text: "L'enregistrement du microphone a échoué." }]);
        };
        recorder.onstop = () => {
          if (recordingTimeoutRef.current !== null) {
            window.clearTimeout(recordingTimeoutRef.current);
            recordingTimeoutRef.current = null;
          }
          setRecording(false);
          mediaRecorderRef.current = null;
          stream.getTracks().forEach(track => track.stop());
          desktopStreamRef.current = null;
          if (recordingFailed) {
            desktopChunksRef.current = [];
            return;
          }
          const audio = new Blob(desktopChunksRef.current, { type: recorder.mimeType || "audio/webm" });
          desktopChunksRef.current = [];
          if (audio.size) {
            void finaliserDictéeBureau(audio);
          } else {
            setMessages(m => [...m, { role: "jarvis", text: "L'enregistrement vocal est vide." }]);
          }
        };
        recorder.start(1000);
        mediaRecorderRef.current = recorder;
        recordingTimeoutRef.current = window.setTimeout(() => {
          if (recorder.state === "recording") recorder.stop();
        }, 90_000);
        setRecording(true);
      }
    } catch (error) {
      setRecording(false);
      desktopStreamRef.current?.getTracks().forEach(track => track.stop());
      desktopStreamRef.current = null;
      setMessages(m => [...m, {
        role: "jarvis",
        text: `Le microphone n'a pas pu démarrer : ${error instanceof Error ? error.message : "autorisation ou modèle vocal indisponible"}.`,
      }]);
    } finally {
      setDictationStarting(false);
    }
  }

  async function toggleWakeWord() {
    if (!isAndroid) return;
    setSpeechProgress(null);
    setWakeWordStarting(true);
    try {
      if (wakeWordActive) {
        await JarvisVoice.stopWakeWord();
        setWakeWordActive(false);
      } else {
        await JarvisVoice.startWakeWord();
        setWakeWordActive(true);
        setSpeechModelInstalled(true);
      }
    } catch (error) {
      setMessages(m => [...m, {
        role: "jarvis",
        text: `L'écoute « Hey Jarvis » n'a pas pu démarrer : ${error instanceof Error ? error.message : "autorisation ou modèle vocal indisponible"}.`,
      }]);
    } finally {
      setWakeWordStarting(false);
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

  async function executerActionDemandee(message: string) {
    const lowered = message.toLowerCase();
    if (!/\b(ouvre|ouvrir|lance|lancer|démarre|démarrer|open|start)\b/.test(lowered)) return;
    const action = lowered.includes("firefox")
      ? "firefox"
      : lowered.includes("telegram")
        ? "telegram"
        : lowered.includes("fichier") || lowered.includes("dossier")
          ? "files"
          : null;
    if (!action) return;
    if (!apiUrl) {
      setMessages(current => [...current, {
        role: "jarvis",
        text: "Pour exécuter cette action sur le PC, configure d'abord sa connexion dans les paramètres.",
      }]);
      return;
    }

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (apiToken) headers.Authorization = `Bearer ${apiToken}`;
      const response = await fetch(`${apiUrl}/api/action`, {
        method: "POST",
        headers,
        body: JSON.stringify({ action }),
      });
      if (!response.ok) throw new Error("Action locale refusée.");
    } catch {
      setMessages(current => [...current, {
        role: "jarvis",
        text: "La réponse vient de Groq, mais l'action sur le PC a échoué. Vérifie la connexion du PC.",
      }]);
    }
  }

  function enregistrerConnexion(event: FormEvent) {
    event.preventDefault();
    const trimmedUrl = serverDraft.trim().replace(/\/+$/, "");
    const normalizedUrl = trimmedUrl && /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : trimmedUrl ? `http://${trimmedUrl}` : "";
    const trimmedToken = tokenDraft.trim();
    setApiUrl(normalizedUrl);
    setApiToken(trimmedToken);
    try {
      localStorage.setItem(API_URL_STORAGE_KEY, normalizedUrl);
      localStorage.setItem(API_TOKEN_STORAGE_KEY, trimmedToken);
    } catch {
      setMessages(m => [...m, { role: "jarvis", text: "Impossible de mémoriser les paramètres sur cet appareil." }]);
    }
  }

  async function enregistrerCleGroq(event: FormEvent) {
    event.preventDefault();
    const key = groqKeyDraft.trim();
    if (!key.startsWith("gsk_") || key.length > 256) {
      setMessages(current => [...current, {
        role: "jarvis",
        text: "Cette clé ne ressemble pas à une clé API Groq valide.",
      }]);
      return;
    }

    try {
      const storageResult = isDesktopApp
        ? await window.jarvisSecureStorage?.saveGroqKey(key)
        : undefined;
      setGroqApiKey(storageResult?.stored ? "" : key);
      setGroqKeyDraft("");
      setGroqKeySaved(Boolean(storageResult?.stored));
      setMessages(current => [...current, {
        role: "jarvis",
        text: storageResult?.stored
          ? "Clé Groq enregistrée dans le stockage sécurisé de cet ordinateur."
          : "Clé Groq active pour cette session seulement. Elle ne sera pas conservée après fermeture.",
      }]);
    } catch (error) {
      setMessages(current => [...current, {
        role: "jarvis",
        text: `La clé n'a pas pu être enregistrée : ${error instanceof Error ? error.message : "erreur inconnue"}.`,
      }]);
    }
  }

  async function supprimerCleGroq() {
    try {
      if (isDesktopApp) await window.jarvisSecureStorage?.deleteGroqKey();
      setGroqApiKey("");
      setGroqKeyDraft("");
      setGroqKeySaved(false);
    } catch (error) {
      setMessages(current => [...current, {
        role: "jarvis",
        text: `La clé enregistrée n'a pas pu être supprimée : ${error instanceof Error ? error.message : "erreur inconnue"}.`,
      }]);
    }
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="logo"><img src={jarvisLogo} alt="Jarvis Vokyvo" /></div>
        <div className="core"><div className="ring"></div><div className="ring2"></div><img className="mascot" src={jarvisMascot} alt="" /></div>
        <p className="subtitle">Assistant personnel d'Aron<br/>Créateur de Vokyvo</p>
        <p className="mode-hint">Toutes les réponses passent par l'API Groq via Internet. L'utilisation peut être facturée.</p>
        {voiceAvailable && <div className="voice-settings">
          <button type="button" className={`voice-toggle ${speakReplies ? "selected" : ""}`} onClick={() => setSpeakReplies(value => !value)}>
            <Icon name="speaker" /> Réponses vocales <span>{speakReplies ? "Activées" : "Désactivées"}</span>
          </button>
          {isAndroid && <button type="button" className={`voice-toggle ${wakeWordActive ? "selected" : ""}`} onClick={() => void toggleWakeWord()} disabled={wakeWordStarting}>
            <Icon name="mic" /> Hey Jarvis <span>{wakeWordStarting ? "Démarrage…" : wakeWordActive ? "Écoute active" : "Désactivé"}</span>
          </button>}
          <p className="mode-hint">{speechModelInstalled ? `Modèle vocal conservé ${isAndroid ? "sur le téléphone" : "sur cet ordinateur"}.` : "Modèle vocal français : environ 40 Mo, téléchargé une seule fois."} La reconnaissance reste locale.{isAndroid ? " L'écoute arrière-plan affiche une notification." : ""}</p>
        </div>}
        <div className="side-btns">
          <button onClick={() => setMessages([{ role: "jarvis", text: "Nouvelle discussion prête, Monsieur." }])}><Icon name="plus" /> Nouvelle discussion</button>
          <button onClick={() => lancer("files")}><Icon name="folder" /> Fichiers</button>
          <button onClick={() => lancer("firefox")}><Icon name="browser" /> Firefox</button>
          <button onClick={() => lancer("telegram")}><Icon name="plane" /> Telegram</button>
        </div>
        <details className="connection-settings">
          <summary><Icon name="settings" /> API et connexion du PC</summary>
          <form onSubmit={enregistrerCleGroq}>
            <label htmlFor="jarvis-groq-key">Clé API Groq</label>
            <input
              id="jarvis-groq-key"
              type="password"
              autoComplete="new-password"
              value={groqKeyDraft}
              onChange={event => setGroqKeyDraft(event.target.value)}
              placeholder={groqConfigured ? "Clé enregistrée" : "gsk_…"}
            />
            <p className="mode-hint">{groqKeySaved ? "Clé chiffrée dans le stockage sécurisé de l'ordinateur." : "La clé n'est jamais inscrite dans le code ; sans stockage sécurisé, elle reste en mémoire pour cette session."}</p>
            <button type="submit">Enregistrer la clé</button>
            {groqConfigured && <button type="button" onClick={() => void supprimerCleGroq()}>Supprimer la clé</button>}
          </form>
          <form onSubmit={enregistrerConnexion}>
            <label htmlFor="jarvis-server">Adresse du serveur</label>
            <input id="jarvis-server" value={serverDraft} onChange={event => setServerDraft(event.target.value)} placeholder="http://192.168.1.20:5000" />
            <label htmlFor="jarvis-token">Clé d'accès Wi-Fi</label>
            <input id="jarvis-token" type="password" autoComplete="new-password" value={tokenDraft} onChange={event => setTokenDraft(event.target.value)} placeholder="Facultative sur ce PC" />
            <button type="submit">Enregistrer</button>
          </form>
        </details>
        <div className="version">V1.4.1 • Jarvis</div>
      </aside>

      <main className="main">
        <header>
          <div><h1>Bonsoir, Monsieur.</h1><p>Que puis-je faire pour Vokyvo ?</p></div>
          <div className={`status ${groqConfigured ? "" : "offline"}`}><span className="dot" /> {groqConfigured ? "GROQ CONFIGURÉ" : "CLÉ GROQ REQUISE"}</div>
        </header>
        <div className="chat">
          {messages.map((m,i)=>(
            <div key={i} className={`msg ${m.role}`}><b>{m.role==="jarvis" ? "JARVIS" : "TOI"}</b><p>{m.text}</p></div>
          ))}
          {loading && <div className="msg jarvis"><p><span className="typing">● ● ●</span> Jarvis consulte Groq...</p></div>}
          {speechProgress !== null && speechProgress < 100 && <div className="msg jarvis"><p>Installation unique du modèle vocal : {speechProgress}%</p></div>}
          {speechError && <div className="msg jarvis"><p>Modèle vocal : {speechError}</p></div>}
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
          {voiceAvailable && <button
            type="button"
            className={`mic-button ${recording ? "recording" : ""}`}
            onClick={() => void toggleDictation()}
            disabled={dictationStarting}
            aria-label={recording ? "Arrêter la dictée" : "Dicter un message"}
            title={recording ? "Arrêter la dictée" : "Dicter un message"}
          ><Icon name={recording ? "stop" : "mic"} /></button>}
          <button type="submit" disabled={loading || !input.trim()}>
            <span>{loading ? "Envoi..." : "Envoyer"}</span>
            <Icon name="send" />
          </button>
        </form>
      </main>
    </div>
  );
}
