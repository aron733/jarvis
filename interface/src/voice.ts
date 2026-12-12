import { registerPlugin } from "@capacitor/core";

export type VoiceTranscription = {
  text: string;
  isFinal: boolean;
};

export type VoiceError = {
  message: string;
};

export type VoiceProgress = {
  progress: number;
};

export type VoiceStatus = {
  installed: boolean;
  wakeWordActive: boolean;
};

type JarvisVoicePlugin = {
  getSpeechModelStatus(): Promise<VoiceStatus>;
  startDictation(): Promise<void>;
  stopDictation(): Promise<void>;
  startWakeWord(): Promise<{ active: boolean }>;
  stopWakeWord(): Promise<{ active: boolean }>;
  getPendingVoiceCommand(): Promise<{ text: string }>;
  speak(options: { text: string }): Promise<void>;
  addListener(eventName: "transcription", listener: (event: VoiceTranscription) => void): Promise<{ remove(): Promise<void> }>;
  addListener(eventName: "voiceError", listener: (event: VoiceError) => void): Promise<{ remove(): Promise<void> }>;
  addListener(eventName: "speechModelProgress", listener: (event: VoiceProgress) => void): Promise<{ remove(): Promise<void> }>;
};

export const JarvisVoice = registerPlugin<JarvisVoicePlugin>("JarvisVoice");
