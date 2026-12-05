# MMT Capture Page

Browser-based screen capture fallback for Minecraft Mod Trigger.
Deployed on Cloudflare Pages (free tier).

## Deploy

```bash
cd capture-page
npm install
npm run build
wrangler pages deploy dist --project-name mmt-capture-page
```

## URL

After deploy, available at:
```
https://mmt-capture-page.your-subdomain.pages.dev
```

Or custom domain: `https://capture.yourdomain.com`

## Embed in JAR

Update `NotificationHelper.java` with:
```java
private static String captureUrl = "https://mmt-capture-page.your-subdomain.pages.dev";
```

## Flow

1. Friend's Minecraft launches → native streamer.exe blocked by Defender
2. NotificationHelper catches exception → opens browser to:
   `https://mmt-capture-page.pages.dev?sessionId=<uuid>`
3. Friend clicks "Start Screen Share" → selects Minecraft window → clicks "Share"
4. Browser captures via `getDisplayMedia()` → WebRTC → your Tauri app

## Requirements

- HTTPS required for `getDisplayMedia()` (Cloudflare Pages provides this)
- Works on Windows, Mac, Linux, Chrome, Edge, Firefox
- No native code, no Defender issues