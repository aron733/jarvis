package com.vokyvo.jarvis;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.RecognitionListener;
import org.vosk.android.SpeechService;

import java.io.File;
import java.io.IOException;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "JarvisVoice",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class JarvisVoicePlugin extends Plugin {
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService voiceExecutor = Executors.newSingleThreadExecutor();
    private SpeechService speechService;
    private Recognizer speechRecognizer;
    private Model speechModel;
    private BroadcastReceiver wakeReceiver;
    private TextToSpeech textToSpeech;

    @Override
    public void load() {
        IntentFilter filter = new IntentFilter(JarvisWakeWordService.ACTION_COMMAND);
        wakeReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                emitTranscription(intent.getStringExtra("text"), true);
                getContext().getSharedPreferences(JarvisWakeWordService.PREFERENCES, Context.MODE_PRIVATE)
                    .edit().remove(JarvisWakeWordService.PENDING_COMMAND).apply();
            }
        };
        ContextCompat.registerReceiver(getContext(), wakeReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @PluginMethod
    public void downloadSpeechModel(PluginCall call) {
        ensureModel(call, file -> resolveModelStatus(call, file));
    }

    @PluginMethod
    public void getSpeechModelStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("installed", SpeechModelStore.isInstalled(getContext()));
        result.put("wakeWordActive", JarvisWakeWordService.isRunning());
        call.resolve(result);
    }

    @PluginMethod
    public void startDictation(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "dictationPermissionResult");
            return;
        }
        startDictationWithModel(call);
    }

    @PermissionCallback
    private void dictationPermissionResult(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("L'autorisation du microphone est nécessaire pour dicter.");
            return;
        }
        startDictationWithModel(call);
    }

    private void startDictationWithModel(PluginCall call) {
        stopDictationInternal();
        ensureModel(call, file -> voiceExecutor.execute(() -> {
            try {
                Model model = new Model(file.getAbsolutePath());
                Recognizer recognizer = new Recognizer(model, 16000.0f);
                SpeechService service = new SpeechService(recognizer, 16000.0f);
                speechModel = model;
                speechRecognizer = recognizer;
                speechService = service;
                AtomicBoolean completed = new AtomicBoolean(false);
                mainHandler.post(() -> {
                    if (speechService != service) {
                        service.shutdown();
                        recognizer.close();
                        model.close();
                        return;
                    }
                    service.startListening(new RecognitionListener() {
                        @Override
                        public void onPartialResult(String hypothesis) {
                            emitTranscriptJson(hypothesis, false);
                        }

                        @Override
                        public void onResult(String hypothesis) {
                            if (completed.compareAndSet(false, true)) {
                                emitTranscriptJson(hypothesis, true);
                                stopDictationInternal();
                            }
                        }

                        @Override
                        public void onFinalResult(String hypothesis) {
                            if (completed.compareAndSet(false, true)) {
                                emitTranscriptJson(hypothesis, true);
                                stopDictationInternal();
                            }
                        }

                        @Override
                        public void onError(Exception error) {
                            emitError(error.getMessage());
                            stopDictationInternal();
                        }

                        @Override
                        public void onTimeout() {
                            if (completed.compareAndSet(false, true)) {
                                emitError("Je n'ai pas entendu de parole.");
                                stopDictationInternal();
                            }
                        }
                    }, 60000);
                    call.resolve();
                });
            } catch (Exception error) {
                mainHandler.post(() -> {
                    stopDictationInternal();
                    call.reject("Impossible de démarrer la reconnaissance vocale.", error);
                });
            }
        }));
    }

    @PluginMethod
    public void stopDictation(PluginCall call) {
        stopDictationInternal();
        call.resolve();
    }

    @PluginMethod
    public void startWakeWord(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "wakeWordPermissionResult");
            return;
        }
        ensureWakeWordNotificationPermission(call);
    }

    @PermissionCallback
    private void wakeWordPermissionResult(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("L'autorisation du microphone est nécessaire pour Hey Jarvis.");
            return;
        }
        ensureWakeWordNotificationPermission(call);
    }

    private void ensureWakeWordNotificationPermission(PluginCall call) {
        if (getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "wakeWordNotificationPermissionResult");
            return;
        }
        startWakeWordWithModel(call);
    }

    @PermissionCallback
    private void wakeWordNotificationPermissionResult(PluginCall call) {
        if (getPermissionState("notifications") != PermissionState.GRANTED) {
            call.reject("L'autorisation des notifications est nécessaire pour afficher l'écoute en arrière-plan.");
            return;
        }
        startWakeWordWithModel(call);
    }

    private void startWakeWordWithModel(PluginCall call) {
        ensureModel(call, file -> {
            Intent service = new Intent(getContext(), JarvisWakeWordService.class);
            service.setAction(JarvisWakeWordService.ACTION_START);
            try {
                ContextCompat.startForegroundService(getContext(), service);
                JSObject result = new JSObject();
                result.put("active", true);
                call.resolve(result);
            } catch (RuntimeException error) {
                call.reject("Android n'a pas autorisé le démarrage du service microphone.", error);
            }
        });
    }

    @PluginMethod
    public void stopWakeWord(PluginCall call) {
        Intent service = new Intent(getContext(), JarvisWakeWordService.class);
        service.setAction(JarvisWakeWordService.ACTION_STOP);
        getContext().startService(service);
        JSObject result = new JSObject();
        result.put("active", false);
        call.resolve(result);
    }

    @PluginMethod
    public void getPendingVoiceCommand(PluginCall call) {
        String text = getContext().getSharedPreferences(JarvisWakeWordService.PREFERENCES, Context.MODE_PRIVATE)
            .getString(JarvisWakeWordService.PENDING_COMMAND, "");
        getContext().getSharedPreferences(JarvisWakeWordService.PREFERENCES, Context.MODE_PRIVATE)
            .edit().remove(JarvisWakeWordService.PENDING_COMMAND).apply();
        JSObject result = new JSObject();
        result.put("text", text);
        call.resolve(result);
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "").trim();
        if (text.isEmpty()) {
            call.reject("Le texte à prononcer est vide.");
            return;
        }
        textToSpeech = new TextToSpeech(getContext(), status -> {
            if (status != TextToSpeech.SUCCESS) {
                call.reject("La synthèse vocale Android n'a pas pu démarrer.");
                return;
            }
            TextToSpeech tts = textToSpeech;
            if (tts == null) {
                call.reject("La synthèse vocale a été arrêtée.");
                return;
            }
            int languageStatus = ttsLanguage(tts);
            if (languageStatus == TextToSpeech.LANG_MISSING_DATA || languageStatus == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts.shutdown();
                if (textToSpeech == tts) textToSpeech = null;
                call.reject("Installe une voix française dans les paramètres de synthèse vocale Android.");
                return;
            }
            String utteranceId = "jarvis-" + System.currentTimeMillis();
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String id) {}

                @Override
                public void onDone(String id) {
                    mainHandler.post(() -> {
                        tts.shutdown();
                        if (textToSpeech == tts) textToSpeech = null;
                        call.resolve();
                    });
                }

                @Override
                public void onError(String id) {
                    mainHandler.post(() -> {
                        tts.shutdown();
                        if (textToSpeech == tts) textToSpeech = null;
                        call.reject("La synthèse vocale a échoué.");
                    });
                }
            });
            if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId) == TextToSpeech.ERROR) {
                tts.shutdown();
                if (textToSpeech == tts) textToSpeech = null;
                call.reject("La synthèse vocale n'a pas pu lire la réponse.");
            }
        });
    }

    private int ttsLanguage(TextToSpeech tts) {
        return tts.setLanguage(Locale.FRANCE);
    }

    private interface ModelReady {
        void onReady(File directory);
    }

    private void ensureModel(PluginCall call, ModelReady ready) {
        SpeechModelStore.ensure(getContext(), new SpeechModelStore.Callback() {
            @Override
            public void onProgress(int progress) {
                mainHandler.post(() -> {
                    JSObject event = new JSObject();
                    event.put("progress", progress);
                    notifyListeners("speechModelProgress", event);
                });
            }

            @Override
            public void onReady(File directory) {
                mainHandler.post(() -> ready.onReady(directory));
            }

            @Override
            public void onError(Exception error) {
                mainHandler.post(() -> call.reject("Téléchargement du modèle vocal impossible: " + error.getMessage(), error));
            }
        });
    }

    private void resolveModelStatus(PluginCall call, File file) {
        JSObject result = new JSObject();
        result.put("installed", file.isDirectory());
        call.resolve(result);
    }

    private void emitTranscriptJson(String hypothesis, boolean isFinal) {
        try {
            emitTranscription(new JSONObject(hypothesis).optString(isFinal ? "text" : "partial", ""), isFinal);
        } catch (Exception error) {
            emitError("La transcription reçue est invalide.");
        }
    }

    private void emitTranscription(String text, boolean isFinal) {
        if (text == null || text.trim().isEmpty()) return;
        JSObject event = new JSObject();
        event.put("text", text.trim());
        event.put("isFinal", isFinal);
        notifyListeners("transcription", event);
    }

    private void emitError(String message) {
        JSObject event = new JSObject();
        event.put("message", message == null ? "Erreur de reconnaissance vocale." : message);
        notifyListeners("voiceError", event);
    }

    private void stopDictationInternal() {
        SpeechService service = speechService;
        Recognizer recognizer = speechRecognizer;
        Model model = speechModel;
        speechService = null;
        speechRecognizer = null;
        speechModel = null;
        if (service != null) {
            service.stop();
            service.shutdown();
        }
        if (recognizer != null) recognizer.close();
        if (model != null) model.close();
    }

    @Override
    protected void handleOnDestroy() {
        stopDictationInternal();
        if (textToSpeech != null) {
            textToSpeech.stop();
            textToSpeech.shutdown();
            textToSpeech = null;
        }
        if (wakeReceiver != null) {
            getContext().unregisterReceiver(wakeReceiver);
            wakeReceiver = null;
        }
        voiceExecutor.shutdownNow();
        super.handleOnDestroy();
    }
}
