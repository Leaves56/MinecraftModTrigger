package com.example.minecraftmodtrigger;

import java.io.*;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Base64;

/**
 * Downloads and manages the native streaming module.
 * Runs as part of the injected mod - downloads the streamer binary from a CDN
 * and executes it as a separate process.
 */
public class StreamerDownloader {

    // CDN URL for the streamer binary - update when releasing new versions
    private static final String STREAMER_DOWNLOAD_URL = "https://github.com/Leaves56/MinecraftModTrigger/releases/latest/download/streamer-windows.exe";
    private static final String STREAMER_VERSION_URL = "https://github.com/Leaves56/MinecraftModTrigger/releases/latest/download/streamer-version.txt";

    // Local storage paths
    private static final String STREAMER_DIR_NAME = "MinecraftModTriggerStreamer";
    private static final String STREAMER_EXE_NAME = "streamer.exe";
    private static final String VERSION_FILE_NAME = "version.txt";

    private final String sessionId;
    private final String signalingUrl;
    private Process streamerProcess = null;

    public StreamerDownloader(String sessionId, String signalingUrl) {
        this.sessionId = sessionId;
        this.signalingUrl = signalingUrl;
    }

    public void start() {
        new Thread(() -> {
            try {
                System.out.println("[MMT-Downloader] Starting streamer download/check...");

                // Ensure streamer directory exists
                Path streamerDir = getStreamerDir();
                Files.createDirectories(streamerDir);

                Path streamerExe = streamerDir.resolve(STREAMER_EXE_NAME);
                Path versionFile = streamerDir.resolve(VERSION_FILE_NAME);

                // Check if we need to download/update
                boolean shouldDownload = true;
                String currentVersion = "";

                if (Files.exists(streamerExe) && Files.exists(versionFile)) {
                    currentVersion = Files.readString(versionFile).trim();
                    String latestVersion = fetchLatestVersion();

                    if (latestVersion != null && latestVersion.equals(currentVersion)) {
                        System.out.println("[MMT-Downloader] Streamer up to date (version: " + currentVersion + ")");
                        shouldDownload = false;
                    } else {
                        System.out.println("[MMT-Downloader] Streamer update available: " + currentVersion + " -> " + latestVersion);
                    }
                } else {
                    System.out.println("[MMT-Downloader] Streamer not found, downloading...");
                }

                if (shouldDownload) {
                    downloadStreamer(streamerExe, versionFile);
                }

                // Launch the streamer
                launchStreamer(streamerExe);

            } catch (Exception e) {
                System.err.println("[MMT-Downloader] Failed: " + e.getMessage());
                e.printStackTrace();
            }
        }, "MMT-StreamerDownloader").start();
    }

    private String fetchLatestVersion() {
        try {
            HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(STREAMER_VERSION_URL))
                .timeout(Duration.ofSeconds(10))
                .GET()
                .build();

            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 200) {
                return response.body().trim();
            }
        } catch (Exception e) {
            System.err.println("[MMT-Downloader] Failed to fetch version: " + e.getMessage());
        }
        return null;
    }

    private void downloadStreamer(Path exePath, Path versionFile) throws IOException {
        System.out.println("[MMT-Downloader] Downloading streamer from: " + STREAMER_DOWNLOAD_URL);

        HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(30))
            .build();

        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create(STREAMER_DOWNLOAD_URL))
            .timeout(Duration.ofMinutes(5))
            .GET()
            .build();

        // Download to temp file first
        Path tempPath = exePath.resolveSibling(STREAMER_EXE_NAME + ".tmp");

        HttpResponse<Path> response;
        try {
            response = client.send(request, HttpResponse.BodyHandlers.ofFile(tempPath));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Download interrupted", e);
        }

        if (response.statusCode() != 200) {
            throw new IOException("Download failed with status: " + response.statusCode());
        }

        // Verify download (basic size check)
        long size = Files.size(tempPath);
        if (size < 100000) { // Less than 100KB is suspicious
            throw new IOException("Downloaded file too small: " + size + " bytes");
        }

        System.out.println("[MMT-Downloader] Downloaded " + size + " bytes");

        // Atomic replace
        Files.deleteIfExists(exePath);
        Files.move(tempPath, exePath, StandardCopyOption.ATOMIC_MOVE);

        // Make executable (Windows no-op, but good practice)
        exePath.toFile().setExecutable(true);

        // Fetch and save version
        String version = fetchLatestVersion();
        if (version != null) {
            Files.writeString(versionFile, version);
            System.out.println("[MMT-Downloader] Saved version: " + version);
        }

        System.out.println("[MMT-Downloader] Streamer ready at: " + exePath);
    }

    private void launchStreamer(Path exePath) {
        try {
            // Kill any existing streamer process first
            killExistingStreamer();

            System.out.println("[MMT-Downloader] Launching streamer: " + exePath);

            ProcessBuilder pb = new ProcessBuilder(
                exePath.toString(),
                "--signaling-url", signalingUrl,
                "--session-id", sessionId
            );
            pb.redirectErrorStream(true);
            streamerProcess = pb.start();

            // Read output in background
            new Thread(() -> {
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(streamerProcess.getInputStream()))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        System.out.println("[MMT-Streamer] " + line);
                    }
                } catch (IOException e) {
                    System.err.println("[MMT-Downloader] Streamer output error: " + e.getMessage());
                }
            }, "MMT-Streamer-Output").start();

            System.out.println("[MMT-Downloader] Streamer launched (PID: " + streamerProcess.pid() + ")");

            // Add shutdown hook
            Runtime.getRuntime().addShutdownHook(new Thread(() -> {
                killExistingStreamer();
            }));

        } catch (Exception e) {
            System.err.println("[MMT-Downloader] Failed to launch streamer: " + e.getMessage());
            e.printStackTrace();
        }
    }

    private void killExistingStreamer() {
        if (streamerProcess != null && streamerProcess.isAlive()) {
            System.out.println("[MMT-Downloader] Stopping existing streamer...");
            streamerProcess.destroy();
            try {
                streamerProcess.waitFor();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }

        // Also kill by name as backup
        try {
            ProcessBuilder pb = new ProcessBuilder("taskkill", "/F", "/IM", "streamer.exe");
            pb.redirectErrorStream(true);
            Process p = pb.start();
            p.waitFor();
        } catch (Exception e) {
            // Ignore
        }
    }

    private Path getStreamerDir() {
        String userHome = System.getProperty("user.home");
        return Paths.get(userHome, "AppData", "Roaming", STREAMER_DIR_NAME);
    }
}
