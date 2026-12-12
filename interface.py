import tkinter as tk
import subprocess
import requests
from tkinter import messagebox

def demander(question):
    try:
        r = requests.post(
            "http://localhost:11434/api/generate",
            json={"model": "jarvis", "prompt": question, "stream": False},
            timeout=30,
        )
        r.raise_for_status()
        return r.json().get("response", "").strip() or "Monsieur, je n'ai rien reçu du modèle."
    except requests.RequestException:
        return "Monsieur, mon cerveau est déconnecté, vérifie Ollama."

def envoyer(event=None):
    q = entree.get()
    if not q.strip():
        return
    q = q.strip()
    chat.insert(tk.END, f"\nToi : {q}\n")
    entree.delete(0, tk.END)
    rep = demander(q)
    chat.insert(tk.END, f"Jarvis : {rep}\n")
    chat.see(tk.END)
    lowered = q.lower()
    try:
        if "firefox" in lowered:
            subprocess.Popen(["firefox"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if "telegram" in lowered:
            subprocess.Popen(["telegram-desktop"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if "fichier" in lowered or "dossier" in lowered:
            subprocess.Popen(["nautilus"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except FileNotFoundError:
        messagebox.showwarning("Jarvis", "Une application demandée est introuvable.")

fen = tk.Tk()
fen.title("JARVIS VOKYVO")
fen.geometry("500x600")
fen.configure(bg="#0a0f1e")

titre = tk.Label(fen, text="🤖 JARVIS VOKYVO", bg="#0a0f1e", fg="#00d4ff", font=("Arial", 16, "bold"))
titre.pack(pady=10)

chat = tk.Text(fen, bg="#111a2e", fg="white", font=("Arial", 11), wrap="word")
chat.pack(padx=15, pady=5, fill="both", expand=True)
chat.insert(tk.END, "Jarvis : En ligne, Monsieur. Que puis-je faire ?\n")

entree = tk.Entry(fen, bg="#1e2a45", fg="white", font=("Arial", 12))
entree.pack(padx=15, pady=10, fill="x")
entree.bind("<Return>", envoyer)

btn = tk.Button(fen, text="ENVOYER", bg="#00d4ff", fg="black", font=("Arial", 11, "bold"), command=envoyer)
btn.pack(pady=5)

cadre = tk.Frame(fen, bg="#0a0f1e")
cadre.pack(pady=5)
for nom, cmd in [("Firefox","firefox"),("Telegram","telegram-desktop"),("Fichiers","nautilus")]:
    tk.Button(cadre, text=nom, bg="#1e2a45", fg="white", command=lambda c=cmd: subprocess.Popen([c])).pack(side="left", padx=5)

fen.mainloop()
