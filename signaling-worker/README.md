# MMT Signaling Worker

WebRTC signaling server for Minecraft Mod Trigger, deployed on Cloudflare Workers (free tier).

## Deploy

```bash
cd signaling-worker
npm install
wrangler login
wrangler deploy
```

## Configure Secrets (after deploy)

```bash
wrangler secret put TURN_USERNAME
wrangler secret put TURN_PASSWORD
wrangler secret put TURN_HOST
```

## Embed in JAR

The signaling URL will be:
```
wss://mmt-signaling.your-subdomain.workers.dev/ws
```

Update `NotificationHelper.java` to use this permanent URL.

## Architecture

- **Durable Objects** for session state (scales to millions of sessions)
- **WebSocket** for real-time SDP/ICE exchange
- **TURN config** served via HTTP API + WebSocket
- **Auto-cleanup** of abandoned sessions

## Session Flow

1. Tauri app creates session via `POST /api/sessions` → gets `sessionId`
2. Tauri app connects viewer: `wss://.../ws?sessionId=X&role=viewer`
3. Friend's Minecraft (injected mod) connects streamer: `wss://.../ws?sessionId=X&role=streamer`
4. Streamer sends offer → forwarded to all viewers
5. Viewers send answers → forwarded to streamer
6. ICE candidates exchanged bidirectionally
6. Media flows peer-to-peer (or via TURN relay)