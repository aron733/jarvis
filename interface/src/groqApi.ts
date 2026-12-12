const CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "openai/gpt-oss-20b";

export async function askGroqWithApiKey(message: string, apiKey: string) {
  const response = await fetch(CHAT_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        {
          role: "system",
          content: "Tu es Jarvis, l'assistant personnel d'Aron. Réponds en français, clairement et avec bienveillance. Pour les demandes d'ouverture d'applications, confirme simplement l'action.",
        },
        { role: "user", content: message.trim() },
      ],
      max_completion_tokens: 500,
      temperature: 0.6,
    }),
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error("La clé Groq est refusée. Vérifie-la ou crée une nouvelle clé.");
  }
  if (response.status === 429) {
    throw new Error("Limite Groq atteinte. Vérifie ton quota et réessaie plus tard.");
  }
  if (!response.ok) throw new Error(`Groq a refusé la demande (HTTP ${response.status}).`);
  const data = await response.json();
  const reply = data.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) throw new Error("Groq n'a pas renvoyé de réponse.");
  return reply.trim();
}
