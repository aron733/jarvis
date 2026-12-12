import os

import requests


GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = "openai/gpt-oss-20b"


class GroqAPIError(Exception):
    pass


def ask_groq(message: str, api_key: str | None = None) -> str:
    key = api_key or os.getenv("GROQ_API_KEY", "")
    if not key.startswith("gsk_") or len(key) > 256:
        raise GroqAPIError("Ajoute une clé API Groq valide dans les paramètres.")

    try:
        response = requests.post(
            GROQ_CHAT_URL,
            headers={"Authorization": f"Bearer {key}"},
            json={
                "model": GROQ_MODEL,
                "messages": [
                    {
                        "role": "system",
                        "content": "Tu es Jarvis, l'assistant personnel d'Aron. Réponds en français, clairement et avec bienveillance. Pour les demandes d'ouverture d'applications, confirme simplement l'action.",
                    },
                    {"role": "user", "content": message.strip()},
                ],
                "max_completion_tokens": 500,
                "temperature": 0.6,
            },
            timeout=60,
        )
    except requests.RequestException as error:
        raise GroqAPIError("Groq ne répond pas. Vérifie ta connexion Internet.") from error

    if response.status_code in (401, 403):
        raise GroqAPIError("La clé Groq est refusée. Vérifie-la ou crée une nouvelle clé.")
    if response.status_code == 429:
        raise GroqAPIError("Limite Groq atteinte. Vérifie ton quota et réessaie plus tard.")
    if response.status_code >= 400:
        raise GroqAPIError(f"Groq a refusé la demande (HTTP {response.status_code}).")

    try:
        reply = response.json().get("choices", [{}])[0].get("message", {}).get("content", "")
    except (AttributeError, IndexError, TypeError, ValueError) as error:
        raise GroqAPIError("La réponse de Groq est invalide.") from error
    if not isinstance(reply, str) or not reply.strip():
        raise GroqAPIError("Groq n'a pas renvoyé de réponse.")
    return reply.strip()
