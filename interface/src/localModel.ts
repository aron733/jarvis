import type { ProgressInfo, TextGenerationPipeline } from "@huggingface/transformers";

const MODEL_ID = "onnx-community/Qwen2.5-1.5B-Instruct";
let generatorPromise: Promise<TextGenerationPipeline> | undefined;

export async function generateOfflineReply(question: string, onProgress: (progress: number) => void) {
  if (!generatorPromise) {
    generatorPromise = (async () => {
      const { env, pipeline } = await import("@huggingface/transformers");
      env.useBrowserCache = true;
      return pipeline("text-generation", MODEL_ID, {
        device: "gpu" in navigator ? "webgpu" : "wasm",
        dtype: "q4f16",
        progress_callback: (progress: ProgressInfo) => {
          if (progress.status === "progress_total") onProgress(Math.round(progress.progress));
        },
      });
    })().catch(error => {
      generatorPromise = undefined;
      throw error;
    });
  }

  const generator = await generatorPromise;
  const result = await generator(
    [
      {
        role: "system",
        content: "Tu es Jarvis, l'assistant personnel d'Aron. Réponds toujours en français, clairement et avec bienveillance.",
      },
      { role: "user", content: question },
    ],
    { max_new_tokens: 180, do_sample: true, temperature: 0.6 },
  );
  const generated = result[0]?.generated_text;
  const content = typeof generated === "string" ? generated : generated?.at(-1)?.content;
  const reply = typeof content === "string"
    ? content
    : content?.map(part => part.type === "text" ? part.text : "").join("");
  if (!reply?.trim()) throw new Error("Le modèle local n'a pas produit de réponse.");
  return reply.trim();
}
