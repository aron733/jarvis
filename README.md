# Jarvis Vokyvo

Assistant personnel en français, avec un agent en ligne de commande, une interface Tkinter et une interface web React.

## Prérequis

- Python 3
- Ollama et le modèle `qwen2.5:1.5b`
- Node.js et pnpm pour l'interface web
- Android Studio/SDK uniquement pour compiler l'APK localement

## Installation

```bash
python3 -m pip install -r requirements.txt
ollama pull qwen2.5:1.5b
ollama create jarvis -f Modelfile
cd interface
pnpm install
```

## Lancement

Pour l'interface web, démarre le serveur Jarvis et Vite dans deux terminaux :

```bash
python3 server.py
```

```bash
cd interface
pnpm dev
```

Ouvre ensuite l'adresse locale affichée par Vite. Ollama doit aussi être lancé pour générer les réponses.

Autres interfaces :

```bash
python3 agent.py
python3 interface.py
```

`ecoute.py` nécessite également un microphone et `arecord`.

## Applications installables

Le workflow GitHub Actions `.github/workflows/build-apps.yml` fabrique :

- un installateur Windows `.exe` ;
- un paquet Debian `.deb` ;
- un APK Android de test (debug).

Après un push sur `main`, récupère les trois fichiers dans les artefacts du workflow GitHub Actions. L'installateur Windows et le paquet Debian embarquent le serveur Python ; Ollama et le modèle restent à installer sur l'ordinateur.

L'APK propose deux modes : « Hors ligne » télécharge une fois le modèle local Qwen quantifié (environ 1,2 à 1,7 Go selon l'appareil), puis répond sans réseau ; « PC / Wi-Fi » se connecte au PC qui exécute Jarvis. Le modèle est conservé dans le stockage local de l'application ; Android doit prendre en charge WebGPU pour une bonne vitesse, avec le processeur en solution de repli.

Sur Android, le bouton microphone permet de dicter une question. La reconnaissance française Vosk (environ 40 Mo) est téléchargée une seule fois puis traitée localement. Les réponses peuvent être lues avec la synthèse vocale Android. « Hey Jarvis » est facultatif : son activation démarre un service microphone en arrière-plan avec une notification persistante. Android peut toutefois arrêter ce service selon les réglages de batterie ; si l'application a été fermée par le système, la commande vocale est conservée jusqu'à la prochaine ouverture.

Dans « Connexion du PC », renseigne l'adresse LAN du PC, par exemple `http://192.168.1.20:5000`, ainsi que sa clé d'accès.

Pour autoriser une connexion Wi-Fi, démarre le serveur sur le PC avec `JARVIS_LAN=1` et une clé secrète dans `JARVIS_API_TOKEN`. Exemple Linux :

```bash
JARVIS_LAN=1 JARVIS_API_TOKEN="$(openssl rand -hex 32)" python3 server.py
```

Le mode Wi-Fi refuse les connexions sans cette clé. Ne partage pas le port 5000 sur Internet ; utilise cette fonction uniquement sur un réseau de confiance.

## Modèle vocal

Les fichiers du modèle Vosk présents localement dans `model-fr/` ne sont pas inclus dans ce dépôt. Ils ne sont pas utilisés par `ecoute.py`.

## Identité visuelle

Les éléments vectoriels de Jarvis (logo, icône, splash et mascotte) sont dans `interface/src/assets/branding/`. Le script `scripts/configure_android.py` applique également l'icône adaptative, la mascotte de démarrage et l'icône de notification au projet Android généré.
