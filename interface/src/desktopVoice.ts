const SAMPLE_RATE = 16000;

function authHeaders(token: string): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function getModelStatus(apiUrl: string, token: string) {
  const response = await fetch(`${apiUrl}/api/voice/model`, { headers: authHeaders(token) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "État du modèle vocal indisponible.");
  return data as { installed: boolean; progress: number; error: string };
}

export async function prepareDesktopSpeechModel(
  apiUrl: string,
  token: string,
  onProgress: (progress: number, error?: string) => void,
) {
  const current = await getModelStatus(apiUrl, token);
  if (current.installed) {
    onProgress(100);
    return;
  }

  const poll = window.setInterval(() => {
    void getModelStatus(apiUrl, token)
      .then(status => {
        onProgress(status.progress, status.error || undefined);
      })
      .catch(error => {
        onProgress(0, error instanceof Error ? error.message : "Progression du téléchargement indisponible.");
      });
  }, 700);
  try {
    const response = await fetch(`${apiUrl}/api/voice/model`, {
      method: "POST",
      headers: authHeaders(token),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Téléchargement du modèle vocal impossible.");
    onProgress(100);
  } finally {
    window.clearInterval(poll);
  }
}

function encodeWav(samples: Float32Array) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeText = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(44 + index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

async function toMonoWav(blob: Blob) {
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    if (decoded.duration > 90) throw new Error("L'enregistrement dépasse 90 secondes.");
    const frameCount = decoded.length;
    const mono = new Float32Array(frameCount);
    for (let channel = 0; channel < decoded.numberOfChannels; channel += 1) {
      const channelData = decoded.getChannelData(channel);
      for (let index = 0; index < frameCount; index += 1) {
        mono[index] += channelData[index] / decoded.numberOfChannels;
      }
    }

    const ratio = decoded.sampleRate / SAMPLE_RATE;
    const resampled = new Float32Array(Math.round(frameCount / ratio));
    if (ratio < 1) {
      for (let index = 0; index < resampled.length; index += 1) {
        const position = index * ratio;
        const start = Math.floor(position);
        const fraction = position - start;
        const next = Math.min(frameCount - 1, start + 1);
        resampled[index] = mono[start] * (1 - fraction) + mono[next] * fraction;
      }
    } else {
      for (let index = 0; index < resampled.length; index += 1) {
        const start = Math.floor(index * ratio);
        const end = Math.min(frameCount, Math.floor((index + 1) * ratio));
        let total = 0;
        for (let frame = start; frame < end; frame += 1) total += mono[frame];
        resampled[index] = total / Math.max(1, end - start);
      }
    }
    return encodeWav(resampled);
  } finally {
    await context.close();
  }
}

export async function transcribeDesktopRecording(blob: Blob, apiUrl: string, token: string) {
  const wav = await toMonoWav(blob);
  const response = await fetch(`${apiUrl}/api/voice/transcribe`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "audio/wav" },
    body: wav,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Reconnaissance vocale impossible.");
  return String(data.text || "").trim();
}

export function speakDesktopReply(text: string) {
  if (!window.speechSynthesis) {
    return Promise.reject(new Error("La synthèse vocale n'est pas disponible sur ce système."));
  }
  window.speechSynthesis.cancel();
  return new Promise<void>((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "fr-FR";
    utterance.onend = () => resolve();
    utterance.onerror = () => reject(new Error("Aucune voix française du système n'est disponible."));
    window.speechSynthesis.speak(utterance);
  });
}
