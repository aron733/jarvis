# Jarvis Vokyvo

Assistant personnel en français, avec un agent en ligne de commande, une interface Tkinter et une interface web React.

## Prérequis

- Python 3
- Node.js et pnpm pour l'interface web
- Android Studio/SDK uniquement pour compiler l'APK localement

## Installation

```bash
python3 -m pip install -r requirements.txt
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

Ouvre ensuite l'adresse locale affichée par Vite. Configure une clé API Groq dans « API et connexion du PC » avant d'envoyer une question.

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

Après un push sur `main`, récupère les trois fichiers dans les artefacts du workflow GitHub Actions. L'installateur Windows et le paquet Debian embarquent le serveur local utilisé pour les actions et la voix.

Toutes les réponses de l'application passent par l'API Groq via HTTPS ; aucun modèle de conversation n'est téléchargé ou exécuté localement. Groq nécessite Internet et peut facturer l'utilisation. Sur desktop, la clé est chiffrée dans le stockage sécurisé du système quand celui-ci est disponible. Sur Android et dans le navigateur, elle reste en mémoire pour la session et doit être saisie à nouveau après fermeture.

Les scripts `agent.py` et `interface.py` utilisent également Groq ; définis `GROQ_API_KEY` dans l'environnement avant de les lancer. Les actions comme ouvrir Firefox, Telegram ou les fichiers sont exécutées localement. La dictée vocale reste locale et n'envoie pas l'audio à Groq.

Sur Android, le bouton microphone permet de dicter une question. La reconnaissance française Vosk (environ 40 Mo) est téléchargée une seule fois puis traitée localement. Les réponses peuvent être lues avec la synthèse vocale Android. « Hey Jarvis » est facultatif : son activation démarre un service microphone en arrière-plan avec une notification persistante. Android peut toutefois arrêter ce service selon les réglages de batterie ; si l'application a été fermée par le système, la commande vocale est conservée jusqu'à la prochaine ouverture.

Dans « API et connexion du PC », configure la clé Groq. Pour déclencher depuis Android des actions sur le PC, renseigne également l'adresse LAN du PC, par exemple `http://192.168.1.20:5000`, ainsi que sa clé d'accès.

Pour autoriser une connexion Wi-Fi, démarre le serveur sur le PC avec `JARVIS_LAN=1` et une clé secrète dans `JARVIS_API_TOKEN`. Exemple Linux :

```bash
JARVIS_LAN=1 JARVIS_API_TOKEN="$(openssl rand -hex 32)" python3 server.py
```

Le mode Wi-Fi refuse les connexions sans cette clé. Ne partage pas le port 5000 sur Internet ; utilise cette fonction uniquement sur un réseau de confiance.

## Modèle vocal

Les fichiers du modèle Vosk présents localement dans `model-fr/` ne sont pas inclus dans ce dépôt. Ils ne sont pas utilisés par `ecoute.py`.

## Identité visuelle

Les éléments vectoriels de Jarvis (logo, icône, splash et mascotte) sont dans `interface/src/assets/branding/`. Le script `scripts/configure_android.py` applique également l'icône adaptative, la mascotte de démarrage et l'icône de notification au projet Android généré.
