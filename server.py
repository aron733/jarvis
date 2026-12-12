from flask import Flask, request, jsonify
from flask_cors import CORS
import requests, subprocess

app = Flask(__name__)
CORS(
    app,
    resources={
        r"/api/*": {
            "origins": [
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "http://localhost:4173",
                "http://127.0.0.1:4173",
            ]
        }
    },
)

MODEL = "jarvis"
OLLAMA_URL = "http://localhost:11434"


def ollama_status():
    try:
        response = requests.get(f"{OLLAMA_URL}/api/tags", timeout=2)
        return response.status_code == 200
    except requests.RequestException:
        return False


def ask_jarvis(message):
    response = requests.post(
        f"{OLLAMA_URL}/api/generate",
        json={"model": MODEL, "prompt": message, "stream": False},
        timeout=30,
    )
    response.raise_for_status()
    data = response.json()
    return data.get("response", "").strip() or "Monsieur, je n'ai rien reçu du modèle."


def run_action(action):
    commands = {
        "firefox": ["firefox"],
        "telegram": ["telegram-desktop"],
        "files": ["nautilus"],
    }
    command = commands.get(action)
    if not command:
        return False
    try:
        subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True
    except FileNotFoundError:
        return False


@app.route("/api/chat", methods=["POST"])
def chat():
    body = request.get_json(silent=True) or {}
    message = body.get("message", "").strip()
    if not message:
        return jsonify({"error": "Le message ne peut pas être vide."}), 400

    try:
        reply = ask_jarvis(message)
    except requests.RequestException:
        reply = "Monsieur, mon cerveau est déconnecté. Vérifie Ollama."

    action_performed = None
    lowered = message.lower()
    if "firefox" in lowered:
        action_performed = "firefox" if run_action("firefox") else None
    elif "telegram" in lowered:
        action_performed = "telegram" if run_action("telegram") else None
    elif "fichier" in lowered or "dossier" in lowered:
        action_performed = "files" if run_action("files") else None

    return jsonify({"reply": reply, "action": action_performed})


@app.route("/api/status", methods=["GET"])
def status():
    return jsonify({"online": ollama_status(), "model": MODEL})


@app.route("/api/action", methods=["POST"])
def action():
    body = request.get_json(silent=True) or {}
    action_name = body.get("action")
    if run_action(action_name):
        return jsonify({"ok": True, "action": action_name})
    return jsonify({"ok": False, "error": "Application introuvable."}), 404


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"ok": True})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
