import hmac
import os
import subprocess
import sys
from pathlib import Path

from flask import Flask, abort, jsonify, request, send_from_directory
from flask_cors import CORS
import requests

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
                "http://localhost",
                "capacitor://localhost",
            ]
        }
    },
)

MODEL = "jarvis"
OLLAMA_URL = "http://localhost:11434"
WEB_DIST = Path(os.environ["JARVIS_WEB_DIST"]) if os.getenv("JARVIS_WEB_DIST") else None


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
    if sys.platform == "win32":
        if action == "files":
            os.startfile(os.path.expanduser("~"))
            return True
        if action == "telegram":
            os.startfile("tg://")
            return True
        if action == "firefox":
            candidates = [
                Path(os.getenv("PROGRAMFILES", "C:/Program Files")) / "Mozilla Firefox/firefox.exe",
                Path(os.getenv("PROGRAMFILES(X86)", "C:/Program Files (x86)")) / "Mozilla Firefox/firefox.exe",
            ]
            firefox = next((path for path in candidates if path.is_file()), None)
            if firefox:
                subprocess.Popen([firefox], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return True
            return False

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


@app.before_request
def require_lan_token():
    if not request.path.startswith("/api/") or request.method == "OPTIONS":
        return None

    token = os.getenv("JARVIS_API_TOKEN")
    is_local = request.remote_addr in ("127.0.0.1", "::1")
    if not is_local:
        if not token:
            return jsonify({"error": "Accès réseau désactivé."}), 403
        authorization = request.headers.get("Authorization", "")
        provided_token = authorization.removeprefix("Bearer ").strip()
        if not hmac.compare_digest(provided_token, token):
            return jsonify({"error": "Clé d'accès invalide."}), 401
    return None


@app.route("/", defaults={"asset_path": ""})
@app.route("/<path:asset_path>")
def web_app(asset_path):
    if not WEB_DIST or not WEB_DIST.is_dir():
        abort(404)
    requested_file = WEB_DIST / asset_path
    if asset_path and requested_file.is_file():
        return send_from_directory(WEB_DIST, asset_path)
    return send_from_directory(WEB_DIST, "index.html")


if __name__ == "__main__":
    lan_mode = os.getenv("JARVIS_LAN") == "1"
    if lan_mode and not os.getenv("JARVIS_API_TOKEN"):
        raise SystemExit("Définis JARVIS_API_TOKEN avant d'activer l'accès Wi-Fi.")
    port = int(os.getenv("JARVIS_PORT", "5000"))
    app.run(host="0.0.0.0" if lan_mode else "127.0.0.1", port=port, use_reloader=False)
