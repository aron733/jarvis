package com.vokyvo.jarvis;

import android.content.Context;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

final class SpeechModelStore {
    interface Callback {
        void onProgress(int progress);
        void onReady(File directory);
        void onError(Exception error);
    }

    private static final String MODEL_NAME = "vosk-model-small-fr-0.22";
    private static final String MODEL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-fr-0.22.zip";
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    private SpeechModelStore() {}

    static File modelDirectory(Context context) {
        return new File(context.getNoBackupFilesDir(), "speech/" + MODEL_NAME);
    }

    static boolean isInstalled(Context context) {
        return new File(modelDirectory(context), "conf/model.conf").isFile();
    }

    static void ensure(Context context, Callback callback) {
        EXECUTOR.execute(() -> {
            try {
                File destination = modelDirectory(context);
                if (!new File(destination, "conf/model.conf").isFile()) {
                    downloadAndExtract(context, callback, destination);
                }
                callback.onReady(destination);
            } catch (Exception error) {
                callback.onError(error);
            }
        });
    }

    private static void downloadAndExtract(Context context, Callback callback, File destination) throws IOException {
        File parent = destination.getParentFile();
        if (parent == null || (!parent.exists() && !parent.mkdirs())) {
            throw new IOException("Impossible de créer le dossier du modèle vocal.");
        }

        File archive = new File(parent, MODEL_NAME + ".zip.part");
        File temporary = new File(parent, MODEL_NAME + ".extracting");
        deleteRecursively(temporary);

        HttpURLConnection connection = (HttpURLConnection) new URL(MODEL_URL).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        connection.setInstanceFollowRedirects(true);
        try {
            connection.connect();
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) {
                throw new IOException("Téléchargement du modèle vocal refusé (HTTP " + status + ").");
            }

            long total = connection.getContentLengthLong();
            long loaded = 0;
            int lastReportedProgress = -1;
            try (InputStream input = new BufferedInputStream(connection.getInputStream());
                 FileOutputStream output = new FileOutputStream(archive)) {
                byte[] buffer = new byte[64 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                    loaded += count;
                    if (total > 0) {
                        int progress = (int) Math.min(95, loaded * 95 / total);
                        if (progress != lastReportedProgress) {
                            callback.onProgress(progress);
                            lastReportedProgress = progress;
                        }
                    }
                }
                output.getFD().sync();
            }
        } finally {
            connection.disconnect();
        }

        if (!temporary.mkdirs()) throw new IOException("Impossible de préparer le modèle vocal.");
        String rootPath = temporary.getCanonicalPath() + File.separator;
        try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(new java.io.FileInputStream(archive)))) {
            ZipEntry entry;
            byte[] buffer = new byte[32 * 1024];
            while ((entry = zip.getNextEntry()) != null) {
                File output = new File(temporary, entry.getName());
                if (!output.getCanonicalPath().startsWith(rootPath)) {
                    throw new IOException("Archive du modèle vocal invalide.");
                }
                if (entry.isDirectory()) {
                    if (!output.isDirectory() && !output.mkdirs()) throw new IOException("Impossible d'extraire le modèle vocal.");
                } else {
                    File outputParent = output.getParentFile();
                    if (outputParent == null || (!outputParent.isDirectory() && !outputParent.mkdirs())) {
                        throw new IOException("Impossible d'extraire le modèle vocal.");
                    }
                    try (BufferedOutputStream stream = new BufferedOutputStream(new FileOutputStream(output))) {
                        int count;
                        while ((count = zip.read(buffer)) != -1) stream.write(buffer, 0, count);
                    }
                }
                zip.closeEntry();
            }
        } finally {
            archive.delete();
        }

        File extractedModel = new File(temporary, MODEL_NAME);
        if (!new File(extractedModel, "conf/model.conf").isFile()) {
            deleteRecursively(temporary);
            throw new IOException("Le fichier téléchargé ne contient pas le modèle vocal attendu.");
        }
        deleteRecursively(destination);
        if (!extractedModel.renameTo(destination)) {
            deleteRecursively(temporary);
            throw new IOException("Impossible d'installer le modèle vocal.");
        }
        deleteRecursively(temporary);
        callback.onProgress(100);
    }

    private static void deleteRecursively(File file) {
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteRecursively(child);
            }
        }
        file.delete();
    }
}
