package com.vokyvo.jarvis;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.speech.tts.TextToSpeech;

import androidx.core.app.NotificationCompat;
import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.RecognitionListener;
import org.vosk.android.SpeechService;

import java.io.File;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class JarvisWakeWordService extends Service implements RecognitionListener {
    static final String ACTION_START = "com.vokyvo.jarvis.voice.START";
    static final String ACTION_STOP = "com.vokyvo.jarvis.voice.STOP";
    static final String ACTION_COMMAND = "com.vokyvo.jarvis.voice.COMMAND";
    static final String PREFERENCES = "jarvis_voice";
    static final String PENDING_COMMAND = "pending_command";

    private static final String CHANNEL_ID = "jarvis_wake_word";
    private static final int NOTIFICATION_ID = 7301;
    private static volatile boolean running;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private SpeechService speechService;
    private Recognizer recognizer;
    private Model model;
    private TextToSpeech textToSpeech;
    private boolean waitingForCommand;

    static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        startForeground(NOTIFICATION_ID, buildNotification("Écoute locale activée"));
        running = true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (speechService == null) prepareRecognition();
        return START_STICKY;
    }

    private void prepareRecognition() {
        updateNotification("Préparation du modèle vocal");
        SpeechModelStore.ensure(this, new SpeechModelStore.Callback() {
            @Override
            public void onProgress(int progress) {
                updateNotification("Installation du modèle vocal : " + progress + "%");
            }

            @Override
            public void onReady(File directory) {
                executor.execute(() -> {
                    try {
                        model = new Model(directory.getAbsolutePath());
                        recognizer = new Recognizer(model, 16000.0f);
                        speechService = new SpeechService(recognizer, 16000.0f);
                        speechService.startListening(JarvisWakeWordService.this);
                        updateNotification("Dis « Hey Jarvis » pour commencer");
                    } catch (Exception error) {
                        updateNotification("Micro indisponible : " + error.getMessage());
                        stopSelf();
                    }
                });
            }

            @Override
            public void onError(Exception error) {
                updateNotification("Modèle vocal indisponible");
                stopSelf();
            }
        });
    }

    @Override
    public void onResult(String hypothesis) {
        processFinalText(readText(hypothesis));
    }

    @Override
    public void onFinalResult(String hypothesis) {
        processFinalText(readText(hypothesis));
    }

    @Override
    public void onPartialResult(String hypothesis) {
    }

    @Override
    public void onError(Exception error) {
        updateNotification("Erreur micro : " + error.getMessage());
        stopSelf();
    }

    @Override
    public void onTimeout() {
        if (running && speechService != null) speechService.startListening(this);
    }

    private String readText(String json) {
        try {
            JSONObject result = new JSONObject(json);
            return result.optString(result.has("text") ? "text" : "partial", "").trim();
        } catch (Exception error) {
            return "";
        }
    }

    private void processFinalText(String text) {
        if (text.isEmpty()) return;
        String normalized = text.toLowerCase(Locale.ROOT);
        int wakeIndex = normalized.indexOf("jarvis");
        if (wakeIndex >= 0) {
            String command = text.substring(wakeIndex + "jarvis".length())
                .replaceFirst("^[\\s,.:;!?-]+", "").trim();
            if (command.length() >= 2) {
                dispatchCommand(command);
                return;
            }
            waitingForCommand = true;
            updateNotification("Jarvis vous écoute — dites votre demande");
            speakWakeAcknowledgement();
            mainHandler.postDelayed(() -> {
                if (waitingForCommand) {
                    waitingForCommand = false;
                    updateNotification("Dis « Hey Jarvis » pour commencer");
                }
            }, 12000);
            return;
        }
        if (waitingForCommand) dispatchCommand(text);
    }

    private void dispatchCommand(String text) {
        waitingForCommand = false;
        getSharedPreferences(PREFERENCES, MODE_PRIVATE).edit().putString(PENDING_COMMAND, text).apply();
        updateNotification("Demande enregistrée — touche pour ouvrir Jarvis");
        Intent event = new Intent(ACTION_COMMAND)
            .setPackage(getPackageName())
            .putExtra("text", text);
        sendBroadcast(event);
    }

    private void speakWakeAcknowledgement() {
        if (textToSpeech == null) {
            textToSpeech = new TextToSpeech(this, status -> {
                if (status == TextToSpeech.SUCCESS && textToSpeech != null) {
                    textToSpeech.setLanguage(Locale.FRANCE);
                    textToSpeech.speak("Oui, Monsieur ?", TextToSpeech.QUEUE_FLUSH, null, "jarvis-wake");
                }
            });
        } else {
            textToSpeech.speak("Oui, Monsieur ?", TextToSpeech.QUEUE_FLUSH, null, "jarvis-wake");
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Écoute Hey Jarvis",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Indique quand Jarvis écoute le mot-clé localement.");
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    private Notification buildNotification(String status) {
        Intent openApp = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent openPending = openApp == null ? null : PendingIntent.getActivity(
            this,
            1,
            openApp,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Intent stopService = new Intent(this, JarvisWakeWordService.class).setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(
            this,
            2,
            stopService,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(com.vokyvo.jarvis.R.drawable.jarvis_notification)
            .setContentTitle("Jarvis — écoute active")
            .setContentText(status)
            .setContentIntent(openPending)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .addAction(0, "Arrêter", stopPending)
            .build();
    }

    private void updateNotification(String status) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null && running) manager.notify(NOTIFICATION_ID, buildNotification(status));
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        updateNotification("Écoute locale active en arrière-plan");
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        running = false;
        waitingForCommand = false;
        if (speechService != null) {
            speechService.stop();
            speechService.shutdown();
            speechService = null;
        }
        if (recognizer != null) {
            recognizer.close();
            recognizer = null;
        }
        if (model != null) {
            model.close();
            model = null;
        }
        if (textToSpeech != null) {
            textToSpeech.stop();
            textToSpeech.shutdown();
            textToSpeech = null;
        }
        executor.shutdownNow();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
