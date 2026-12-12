import os
import shutil
import subprocess
from pathlib import Path

def parler(texte):
    print(f"Jarvis : {texte}")
    subprocess.run(
        ["espeak-ng", "-v", "fr", texte],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

def demander_ollama(question):
    result = subprocess.run(
        ["ollama", "run", "jarvis", question],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        return "Monsieur, mon cerveau est déconnecté. Vérifie Ollama."
    return result.stdout.strip() or "Monsieur, je n'ai rien reçu du modèle."

def lancer_application(app):
    if shutil.which(app):
        subprocess.Popen([app], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True

    for command in (["gtk-launch", app], ["snap", "run", app], ["flatpak", "run", app]):
        try:
            subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return True
        except FileNotFoundError:
            continue

    applications = [
        *Path("/usr/share/applications").glob(f"*{app.lower()}*.desktop"),
        *Path.home().joinpath(".local/share/applications").glob(f"*{app.lower()}*.desktop"),
    ]
    if applications:
        desktop = applications[0].stem
        subprocess.Popen(["gtk-launch", desktop], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True
    return False

def agir(question):
    q = question.lower().strip()
    if q.startswith("ouvre "):
        app = q.replace("ouvre ", "").strip()
        app = app.replace("une app", "").replace("l'app", "").strip()
        if not app or app == "une app":
            return "Quelle app je dois ouvrir, Monsieur ? Dis-moi le nom."
        if lancer_application(app):
            return f"J'ouvre {app}, Monsieur."
        return f"Je trouve pas {app}, Monsieur. Tu es sûr du nom ?"
    if "crée un dossier" in q or "cree un dossier" in q:
        nom = q.replace("crée un dossier", "").replace("cree un dossier", "").strip() or "Vokyvo"
        os.makedirs(os.path.expanduser(f"~/{nom}"), exist_ok=True)
        return f"Dossier {nom} créé, Monsieur."
    return None

print("🤖 JARVIS AGENT V2 - Générique - En ligne, Monsieur.")
parler("Agent Jarvis version deux en ligne, je peux ouvrir n'importe quelle application.")
while True:
    question = input("\nToi : ")
    if question.lower() in ["quitte", "exit"]:
        parler("Au revoir Monsieur")
        break
    action = agir(question)
    if action:
        parler(action)
    else:
        parler(demander_ollama(question))
