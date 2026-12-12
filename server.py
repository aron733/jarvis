import hmac
import io
import json
import os
import shutil
import subprocess
import sys
import threading
import urllib.request
import wave
import zipfile
from pathlib import Path, PurePosixPath

from flask import Flask, abort, jsonify, request, send_file, send_from_directory
from flask_cors import CORS
import requests

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024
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
SPEECH_MODEL_NAME = "vosk-model-small-fr-0.22"
SPEECH_MODEL_URL = f"https://alphacephei.com/vosk/models/{SPEECH_MODEL_NAME}.zip"
SPEECH_DATA_DIR = Path(os.getenv("JARVIS_DATA_DIR", Path.home() / ".jarvis")) / "speech"
SPEECH_MODEL_DIR = SPEECH_DATA_DIR / SPEECH_MODEL_NAME
_speech_download_lock = threading.Lock()
_speech_state_lock = threading.Lock()
_speech_model_lock = threading.Lock()
_recognition_lock = threading.Lock()
_speech_state = {"downloading": False, "progress": 0, "error": ""}
_vosk_model = None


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


def speech_model_installed():
    return (SPEECH_MODEL_DIR / "conf" / "model.conf").is_file()


def speech_model_status():
    with _speech_state_lock:
        state = dict(_speech_state)
    state["installed"] = speech_model_installed()
    if state["installed"]:
        state["progress"] = 100
    return state


def ensure_speech_model():
    if speech_model_installed():
        return SPEECH_MODEL_DIR

    with _speech_download_lock:
        if speech_model_installed():
            return SPEECH_MODEL_DIR

        SPEECH_DATA_DIR.mkdir(parents=True, exist_ok=True)
        archive_path = SPEECH_DATA_DIR / f"{SPEECH_MODEL_NAME}.zip.part"
        extraction_dir = SPEECH_DATA_DIR / f"{SPEECH_MODEL_NAME}.extracting"
        if extraction_dir.exists():
            shutil.rmtree(extraction_dir)

        with _speech_state_lock:
            _speech_state.update(downloading=True, progress=0, error="")

        try:
            download_request = urllib.request.Request(
                SPEECH_MODEL_URL,
                headers={"User-Agent": "Jarvis-Vokyvo/1.3"},
            )
            with urllib.request.urlopen(download_request, timeout=30) as response:
                total_size = int(response.headers.get("Content-Length", "0"))
                downloaded = 0
                with archive_path.open("wb") as archive_file:
                    while chunk := response.read(64 * 1024):
                        downloaded += len(chunk)
                        if downloaded > 100 * 1024 * 1024:
                            raise ValueError("Le modèle vocal dépasse la taille maximale autorisée.")
                        archive_file.write(chunk)
                        if total_size:
                            with _speech_state_lock:
                                _speech_state["progress"] = min(90, downloaded * 90 // total_size)
                    archive_file.flush()
                    os.fsync(archive_file.fileno())

            extraction_dir.mkdir()
            with zipfile.ZipFile(archive_path) as archive:
                extracted_size = 0
                for entry in archive.infolist():
                    normalized_name = entry.filename.replace("\\", "/")
                    entry_path = PurePosixPath(normalized_name)
                    if entry_path.is_absolute() or ".." in entry_path.parts:
                        raise ValueError("Archive du modèle vocal invalide.")
                    if entry_path.parts and entry_path.parts[0] != SPEECH_MODEL_NAME:
                        raise ValueError("Archive du modèle vocal invalide.")
                    extracted_size += entry.file_size
                    if extracted_size > 200 * 1024 * 1024:
                        raise ValueError("Le modèle vocal extrait dépasse la taille maximale autorisée.")
                    output_path = extraction_dir.joinpath(*entry_path.parts)
                    if not output_path.resolve().is_relative_to(extraction_dir.resolve()):
                        raise ValueError("Archive du modèle vocal invalide.")
                    if entry.is_dir():
                        output_path.mkdir(parents=True, exist_ok=True)
                    else:
                        output_path.parent.mkdir(parents=True, exist_ok=True)
                        with archive.open(entry) as source, output_path.open("wb") as target:
                            shutil.copyfileobj(source, target)

            extracted_model = extraction_dir / SPEECH_MODEL_NAME
            if not (extracted_model / "conf" / "model.conf").is_file():
                raise ValueError("L'archive téléchargée ne contient pas le modèle Vosk attendu.")
            if SPEECH_MODEL_DIR.exists():
                shutil.rmtree(SPEECH_MODEL_DIR)
            os.replace(extracted_model, SPEECH_MODEL_DIR)
            with _speech_state_lock:
                _speech_state.update(progress=100, error="")
            return SPEECH_MODEL_DIR
        except Exception as error:
            with _speech_state_lock:
                _speech_state["error"] = str(error)
            raise
        finally:
            archive_path.unlink(missing_ok=True)
            if extraction_dir.exists():
                shutil.rmtree(extraction_dir)
            with _speech_state_lock:
                _speech_state["downloading"] = False


def get_vosk_model():
    global _vosk_model
    with _speech_model_lock:
        if _vosk_model is None:
            from vosk import Model, SetLogLevel

            SetLogLevel(-1)
            _vosk_model = Model(str(SPEECH_MODEL_DIR))
        return _vosk_model


def transcribe_wav(audio_bytes):
    with wave.open(io.BytesIO(audio_bytes), "rb") as audio_file:
        if (
            audio_file.getnchannels() != 1
            or audio_file.getsampwidth() != 2
            or audio_file.getframerate() != 16000
            or audio_file.getnframes() > 16000 * 90
        ):
            raise ValueError("L'audio doit être mono, 16 kHz, 16 bits et durer moins de 90 secondes.")
        pcm_data = audio_file.readframes(audio_file.getnframes())
    if not pcm_data:
        raise ValueError("L'enregistrement vocal est vide.")

    from vosk import KaldiRecognizer

    with _recognition_lock:
        recognizer = KaldiRecognizer(get_vosk_model(), 16000)
        segments = []
        for offset in range(0, len(pcm_data), 8000):
            if recognizer.AcceptWaveform(pcm_data[offset : offset + 8000]):
                segments.append(json.loads(recognizer.Result()).get("text", ""))
        segments.append(json.loads(recognizer.FinalResult()).get("text", ""))
        return " ".join(segment for segment in segments if segment).strip()


def is_loopback_request():
    return request.remote_addr in ("127.0.0.1", "::1")


@app.route("/api/voice/model", methods=["GET", "POST"])
def voice_model():
    if not is_loopback_request():
        return jsonify({"error": "La configuration vocale est réservée à l'application locale."}), 403
    if request.method == "GET":
        return jsonify(speech_model_status())
    try:
        ensure_speech_model()
    except Exception as error:
        return jsonify({"error": f"Téléchargement du modèle vocal impossible : {error}"}), 502
    return jsonify(speech_model_status())


@app.route("/api/voice/transcribe", methods=["POST"])
def voice_transcribe():
    if not is_loopback_request():
        return jsonify({"error": "La reconnaissance vocale est réservée à l'application locale."}), 403
    if not speech_model_installed():
        return jsonify({"error": "Le modèle vocal français n'est pas encore installé."}), 409
    try:
        text = transcribe_wav(request.get_data(cache=False))
    except (wave.Error, EOFError, ValueError) as error:
        return jsonify({"error": f"Enregistrement vocal invalide : {error}"}), 400
    except Exception as error:
        return jsonify({"error": f"Reconnaissance vocale impossible : {error}"}), 500
    return jsonify({"text": text})


@app.route("/api/voice/speak", methods=["POST"])
def voice_speak():
    if not is_loopback_request():
        return jsonify({"error": "La synthèse vocale est réservée à l'application locale."}), 403
    body = request.get_json(silent=True) or {}
    text = body.get("text")
    if not isinstance(text, str) or not text.strip():
        return jsonify({"error": "Le texte à lire ne peut pas être vide."}), 400
    if len(text) > 2000:
        return jsonify({"error": "Le texte à lire est trop long."}), 400

    speaker = shutil.which("espeak-ng")
    if not speaker:
        return jsonify({"error": "Le moteur vocal eSpeak NG n'est pas installé."}), 503
    try:
        result = subprocess.run(
            [speaker, "-v", "fr", "--stdout", text.strip()],
            capture_output=True,
            timeout=30,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return jsonify({"error": "La synthèse vocale a dépassé le délai autorisé."}), 504
    if result.returncode or not result.stdout:
        return jsonify({"error": "Le moteur vocal n'a pas pu générer la réponse."}), 500
    return send_file(io.BytesIO(result.stdout), mimetype="audio/wav")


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
