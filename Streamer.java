package com.example.minecraftmodtrigger;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.UUID;

/**
 * Java-based WHIP streamer - runs inside Minecraft JVM, no native extraction needed.
 * Uses Google WebRTC for encoding, WHIP (HTTP) for signaling.
 */
public class Streamer {

    private static final String WHIP_ENDPOINT = "https://mmt-signaling.eliasnewiger2010.workers.dev/whip";
    private static final int CAPTURE_FPS = 30;
    private static final int FRAME_INTERVAL_MS = 1000 / CAPTURE_FPS;

    private final HttpClient httpClient;
    private final Gson gson;
    private final ScheduledExecutorService captureExecutor;
    private final String sessionId;
    private final String signalingUrl;

    // WebRTC components (google-webrtc)
    private org.webrtc.PeerConnection peerConnection;
    private org.webrtc.VideoSource videoSource;
    private org.webrtc.VideoTrack localVideoTrack;
    private org.webrtc.MediaConstraints constraints;
    private org.webrtc.EglBase eglBase;

    // Capture
    private Robot robot;
    private Rectangle screenRect;
    private volatile boolean running = false;
    private volatile boolean connected = false;

    public Streamer(String sessionId, String signalingUrl) {
        this.sessionId = sessionId;
        this.signalingUrl = signalingUrl;
        this.httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();
        this.gson = new Gson();
        this.captureExecutor = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "MMT-Streamer-Capture");
            t.setDaemon(true);
            return t;
        });
    }

    public void start() {
        System.out.println("[MMT-Streamer] Starting Java WHIP streamer for session: " + sessionId);

        try {
            // Initialize screen capture
            initializeCapture();

            // Initialize WebRTC
            initializeWebRTC();

            // Create offer and send via WHIP
            createAndSendOffer();

            // Start capture loop
            startCaptureLoop();

            running = true;
            System.out.println("[MMT-Streamer] Streamer started successfully");

        } catch (Exception e) {
            System.err.println("[MMT-Streamer] Failed to start: " + e.getMessage());
            e.printStackTrace();
            stop();
        }
    }

    private void initializeCapture() throws AWTException {
        this.robot = new Robot();
        GraphicsEnvironment ge = GraphicsEnvironment.getLocalGraphicsEnvironment();
        GraphicsDevice[] screens = ge.getScreenDevices();
        // Capture all screens combined
        Rectangle totalBounds = new Rectangle();
        for (GraphicsDevice screen : screens) {
            totalBounds = totalBounds.union(screen.getDefaultConfiguration().getBounds());
        }
        this.screenRect = totalBounds;
        System.out.println("[MMT-Streamer] Capture area: " + screenRect.width + "x" + screenRect.height);
    }

    private void initializeWebRTC() {
        // Initialize EGL base for hardware acceleration
        this.eglBase = org.webrtc.EglBase.create();

        // Create PeerConnectionFactory
        org.webrtc.PeerConnectionFactory.initialize(
            org.webrtc.PeerConnectionFactory.InitializationOptions.builder(null)
                .setEnableInternalTracer(true)
                .createInitializationOptions()
        );

        org.webrtc.PeerConnectionFactory.Options factoryOptions = new org.webrtc.PeerConnectionFactory.Options();
        factoryOptions.networkIgnoreMask = 0;

        org.webrtc.PeerConnectionFactory factory = org.webrtc.PeerConnectionFactory.builder()
            .setOptions(factoryOptions)
            .setVideoEncoderFactory(new org.webrtc.DefaultVideoEncoderFactory(
                eglBase.getEglBaseContext(), true, true))
            .setVideoDecoderFactory(new org.webrtc.DefaultVideoDecoderFactory(eglBase.getEglBaseContext()))
            .createPeerConnectionFactory();

        // Create video source and track
        this.videoSource = factory.createVideoSource(false);
        this.localVideoTrack = factory.createVideoTrack("screen", videoSource);

        // Configure PeerConnection
        this.constraints = new org.webrtc.MediaConstraints();
        constraints.mandatory.add(new org.webrtc.MediaConstraints.KeyValuePair("OfferToReceiveAudio", "false"));
        constraints.mandatory.add(new org.webrtc.MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"));

        org.webrtc.PeerConnection.RTCConfiguration rtcConfig = new org.webrtc.PeerConnection.RTCConfiguration();
        rtcConfig.iceServers.add(new org.webrtc.PeerConnection.IceServer("stun:stun.l.google.com:19302"));
        rtcConfig.sdpSemantics = org.webrtc.PeerConnection.RTCConfiguration.SdpSemantics.UNIFIED_PLAN;
        rtcConfig.bundlePolicy = org.webrtc.PeerConnection.RTCConfiguration.BundlePolicy.MAXBUNDLE;

        this.peerConnection = factory.createPeerConnection(rtcConfig, new SimplePCObserver());
        this.peerConnection.addTrack(localVideoTrack, List.of("stream"));
    }

    private void createAndSendOffer() {
        System.out.println("[MMT-Streamer] Creating WebRTC offer...");

        peerConnection.createOffer(new SimpleSdpObserver() {
            @Override
            public void onCreateSuccess(org.webrtc.SessionDescription sdp) {
                System.out.println("[MMT-Streamer] Offer created, setting local description...");
                peerConnection.setLocalDescription(new SimpleSdpObserver() {
                    @Override
                    public void onSetSuccess() {
                        System.out.println("[MMT-Streamer] Local description set, sending via WHIP...");
                        sendWhipOffer(sdp);
                    }

                    @Override
                    public void onSetFailure(String error) {
                        System.err.println("[MMT-Streamer] Failed to set local description: " + error);
                    }
                }, sdp);
            }

            @Override
            public void onCreateFailure(String error) {
                System.err.println("[MMT-Streamer] Failed to create offer: " + error);
            }
        }, constraints);
    }

    private void sendWhipOffer(org.webrtc.SessionDescription offer) {
        try {
            String whipUrl = WHIP_ENDPOINT + "?sessionId=" + sessionId;

            JsonObject payload = new JsonObject();
            payload.addProperty("type", offer.type.canonicalForm());
            payload.addProperty("sdp", offer.description);

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(whipUrl))
                .header("Content-Type", "application/sdp")
                .header("Accept", "application/sdp")
                .timeout(Duration.ofSeconds(30))
                .POST(HttpRequest.BodyPublishers.ofString(offer.description))
                .build();

            httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString())
                .thenApply(HttpResponse::body)
                .thenAccept(this::handleWhipAnswer)
                .exceptionally(e -> {
                    System.err.println("[MMT-Streamer] WHIP request failed: " + e.getMessage());
                    return null;
                });

        } catch (Exception e) {
            System.err.println("[MMT-Streamer] Failed to send WHIP offer: " + e.getMessage());
            e.printStackTrace();
        }
    }

    private void handleWhipAnswer(String answerSdp) {
        if (answerSdp == null || answerSdp.isEmpty()) {
            System.err.println("[MMT-Streamer] Empty WHIP answer");
            return;
        }

        System.out.println("[MMT-Streamer] Received WHIP answer, setting remote description...");

        org.webrtc.SessionDescription answer = new org.webrtc.SessionDescription(
            org.webrtc.SessionDescription.Type.ANSWER, answerSdp);

        peerConnection.setRemoteDescription(new SimpleSdpObserver() {
            @Override
            public void onSetSuccess() {
                System.out.println("[MMT-Streamer] WebRTC connection established!");
                connected = true;
            }

            @Override
            public void onSetFailure(String error) {
                System.err.println("[MMT-Streamer] Failed to set remote description: " + error);
            }
        }, answer);
    }

    private void startCaptureLoop() {
        captureExecutor.scheduleAtFixedRate(() -> {
            if (!running) return;

            try {
                captureAndPushFrame();
            } catch (Exception e) {
                System.err.println("[MMT-Streamer] Capture error: " + e.getMessage());
            }
        }, 0, FRAME_INTERVAL_MS, TimeUnit.MILLISECONDS);
    }

    private void captureAndPushFrame() {
        // Capture screen
        BufferedImage image = robot.createScreenCapture(screenRect);

        // Convert to I420 buffer for WebRTC
        int width = image.getWidth();
        int height = image.getHeight();

        // Create I420 buffer (YUV420p)
        org.webrtc.VideoFrame.I420Buffer i420Buffer = org.webrtc.JavaI420Buffer.allocate(width, height);

        // Convert BufferedImage (ARGB) to I420
        argbToI420(image, i420Buffer);

        // Create VideoFrame and push to source
        org.webrtc.VideoFrame frame = new org.webrtc.VideoFrame(i420Buffer, 0, System.nanoTime() / 1000);
        videoSource.onFrame(frame);

        // Release buffer reference
        i420Buffer.release();
    }

    private void argbToI420(BufferedImage image, org.webrtc.VideoFrame.I420Buffer i420) {
        int width = image.getWidth();
        int height = image.getHeight();

        byte[] yData = i420.getDataY();
        byte[] uData = i420.getDataU();
        byte[] vData = i420.getDataV();
        int yStride = i420.getStrideY();
        int uStride = i420.getStrideU();
        int vStride = i420.getStrideV();

        // Get ARGB pixels
        int[] argb = new int[width * height];
        image.getRGB(0, 0, width, height, argb, 0, width);

        // Convert ARGB to YUV420 (I420)
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                int pixel = argb[y * width + x];
                int r = (pixel >> 16) & 0xFF;
                int g = (pixel >> 8) & 0xFF;
                int b = pixel & 0xFF;

                // YUV conversion (BT.601)
                int yVal = (int) (0.299 * r + 0.587 * g + 0.114 * b);
                int uVal = (int) (-0.169 * r - 0.331 * g + 0.500 * b + 128);
                int vVal = (int) (0.500 * r - 0.419 * g - 0.081 * b + 128);

                yData[y * yStride + x] = (byte) clamp(yVal);

                // Subsample U/V (4:2:0)
                if (y % 2 == 0 && x % 2 == 0) {
                    int uvIdx = (y / 2) * uStride + (x / 2);
                    uData[uvIdx] = (byte) clamp(uVal);
                    vData[uvIdx] = (byte) clamp(vVal);
                }
            }
        }
    }

    private int clamp(int val) {
        return Math.max(0, Math.min(255, val));
    }

    public void stop() {
        System.out.println("[MMT-Streamer] Stopping streamer...");
        running = false;
        connected = false;

        captureExecutor.shutdownNow();

        if (peerConnection != null) {
            peerConnection.close();
            peerConnection = null;
        }

        if (videoSource != null) {
            videoSource.dispose();
            videoSource = null;
        }

        if (localVideoTrack != null) {
            localVideoTrack.dispose();
            localVideoTrack = null;
        }

        if (eglBase != null) {
            eglBase.release();
            eglBase = null;
        }

        if (robot != null) {
            // Robot has no explicit dispose
        }

        System.out.println("[MMT-Streamer] Streamer stopped");
    }

    public boolean isRunning() {
        return running;
    }

    public boolean isConnected() {
        return connected;
    }

    // Simple observers to reduce boilerplate
    private static class SimplePCObserver implements org.webrtc.PeerConnection.Observer {
        @Override public void onSignalingChange(org.webrtc.PeerConnection.SignalingState state) {}
        @Override public void onIceConnectionChange(org.webrtc.PeerConnection.IceConnectionState state) {
            System.out.println("[MMT-Streamer] ICE state: " + state);
        }
        @Override public void onIceConnectionReceivingChange(boolean receiving) {}
        @Override public void onIceGatheringChange(org.webrtc.PeerConnection.IceGatheringState state) {}
        @Override public void onIceCandidate(org.webrtc.IceCandidate candidate) {}
        @Override public void onIceCandidatesRemoved(org.webrtc.IceCandidate[] candidates) {}
        @Override public void onAddStream(org.webrtc.MediaStream stream) {}
        @Override public void onRemoveStream(org.webrtc.MediaStream stream) {}
        @Override public void onDataChannel(org.webrtc.DataChannel channel) {}
        @Override public void onRenegotiationNeeded() {}
        @Override public void onAddTrack(org.webrtc.RtpReceiver receiver, org.webrtc.MediaStream[] streams) {}
        @Override public void onTrack(org.webrtc.RtpTransceiver transceiver) {}
    }

    private static abstract class SimpleSdpObserver implements org.webrtc.SdpObserver {
        @Override public void onCreateSuccess(org.webrtc.SessionDescription sdp) {}
        @Override public void onSetSuccess() {}
        @Override public void onCreateFailure(String error) {}
        @Override public void onSetFailure(String error) {}
    }
}
