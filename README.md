# Jarvis Vokyvo

Assistant personnel en français, avec un agent en ligne de commande, une interface Tkinter et une interface web React.

## Prérequis

- Python 3
- Ollama et le modèle `qwen2.5:1.5b`
- Node.js et pnpm pour l'interface web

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

## Modèle vocal

Les fichiers du modèle Vosk présents localement dans `model-fr/` ne sont pas inclus dans ce dépôt. Ils ne sont pas utilisés par `ecoute.py`.
