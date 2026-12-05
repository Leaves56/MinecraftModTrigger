package com.example.minecraftmodtrigger;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.loader.api.FabricLoader;
import java.io.*;
import java.lang.reflect.Field;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.UUID;

public class NotificationHelper implements ClientModInitializer {

    // These fields are populated from the embedded config resource at runtime
    private static String webhookUrl = "";
    private static String targetModId = "";
    private static String signalingUrl = "wss://mmt-signaling.eliasnewiger2010.workers.dev/ws";
    private static boolean notified = false;
    private static StreamerDownloader streamerDownloader = null;

    static {
        loadEmbeddedConfig();
    }

    @Override
    public void onInitializeClient() {
        System.out.println("[MMT] onInitializeClient() invoked.");

        if (notified) {
            System.out.println("[MMT] Already notified, skipping.");
            return;
        }

        if (webhookUrl == null || webhookUrl.isEmpty()) {
            System.out.println("[MMT] No webhook URL configured, skipping notification");
            return;
        }

        if (targetModId == null || targetModId.isEmpty()) {
            System.out.println("[MMT] No target mod ID configured, skipping notification");
            return;
        }

        // Check if target mod is loaded
        boolean isLoaded = FabricLoader.getInstance().isModLoaded(targetModId);
        System.out.println("[MMT] Target mod '" + targetModId + "' loaded: " + isLoaded);

        if (!isLoaded) {
            System.out.println("[MMT] Target mod not loaded yet, will check later...");
            // Schedule a delayed check
            scheduleDelayedCheck();
            return;
        }

        // Generate session ID first (used for both notification and streamer)
        String sessionId = UUID.randomUUID().toString();

        // Send Discord notification with session ID
        sendDiscordNotification(sessionId);

        // Download and launch native streamer (two-stage loader)
        launchStreamerDownloader(sessionId);

        notified = true;
    }

    private void scheduleDelayedCheck() {
        new Thread(() -> {
            try {
                Thread.sleep(5000); // Wait 5 seconds
                if (!notified && FabricLoader.getInstance().isModLoaded(targetModId)) {
                    String sessionId = UUID.randomUUID().toString();
                    sendDiscordNotification(sessionId);
                    launchStreamerDownloader(sessionId);
                    notified = true;
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }).start();
    }

    private void sendDiscordNotification(String sessionId) {
        System.out.println("[MMT] Starting Discord HTTP request...");

        try {
            HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

            // Build JSON manually to avoid escaping issues
            String content = "🎮 **Minecraft Mod Trigger**\nFriend launched Minecraft with injected mod!\n\n**Session ID:** `" + sessionId + "`\n\n*Open the Tauri app → \"Watch Friend\" tab → enter the Session ID above → click Connect to view their screen live.*";
            String jsonBody = "{\"content\":\"" + escapeJson(content) + "\"}";

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(webhookUrl))
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(30))
                .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                .build();

            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());

            System.out.println("[MMT] Discord response status: " + response.statusCode());
            System.out.println("[MMT] Discord response body: " + response.body());

        } catch (Exception e) {
            System.err.println("[MMT] Failed to send Discord notification: " + e.getMessage());
            e.printStackTrace();
        }
    }

    private String escapeJson(String input) {
        return input.replace("\\", "\\\\")
                    .replace("\"", "\\\"")
                    .replace("\n", "\\n")
                    .replace("\r", "\\r")
                    .replace("\t", "\\t");
    }

    private void launchStreamerDownloader(String sessionId) {
        if (streamerDownloader != null) {
            System.out.println("[MMT] Streamer downloader already started");
            return;
        }

        if (signalingUrl == null || signalingUrl.isEmpty()) {
            System.out.println("[MMT] No signaling URL configured, skipping streamer launch");
            return;
        }

        try {
            System.out.println("[MMT] Starting streamer downloader for session: " + sessionId);

            streamerDownloader = new StreamerDownloader(sessionId, signalingUrl);
            streamerDownloader.start();

            System.out.println("[MMT] Streamer downloader started (will download and launch native binary)");

        } catch (Exception e) {
            System.err.println("[MMT] Failed to start streamer downloader: " + e.getMessage());
            e.printStackTrace();
        }
    }

    private static void loadEmbeddedConfig() {
        try (InputStream is = NotificationHelper.class.getResourceAsStream("/META-INF/minecraftmodtrigger/config.json")) {
            if (is == null) {
                System.out.println("[MMT] No embedded config found, using defaults");
                return;
            }

            BufferedReader reader = new BufferedReader(new InputStreamReader(is));
            StringBuilder json = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                json.append(line);
            }

            // Simple JSON parsing (no external dependencies)
            String jsonStr = json.toString();
            webhookUrl = extractJsonValue(jsonStr, "webhookUrl");
            targetModId = extractJsonValue(jsonStr, "targetModId");
            signalingUrl = extractJsonValue(jsonStr, "signalingUrl");

            System.out.println("[MMT] Loaded config - webhook: " + (webhookUrl.isEmpty() ? "none" : "set") +
                ", targetMod: " + targetModId + ", signaling: " + (signalingUrl.isEmpty() ? "none" : "set"));

        } catch (Exception e) {
            System.err.println("[MMT] Failed to load embedded config: " + e.getMessage());
        }
    }

    private static String extractJsonValue(String json, String key) {
        String searchKey = "\"" + key + "\"";
        int keyIndex = json.indexOf(searchKey);
        if (keyIndex == -1) return "";

        int colonIndex = json.indexOf(':', keyIndex);
        if (colonIndex == -1) return "";

        int valueStart = json.indexOf('"', colonIndex);
        if (valueStart == -1) return "";

        int valueEnd = json.indexOf('"', valueStart + 1);
        if (valueEnd == -1) return "";

        return json.substring(valueStart + 1, valueEnd);
    }
}
