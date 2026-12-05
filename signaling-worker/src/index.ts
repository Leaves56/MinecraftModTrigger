// MMT Signaling Worker - Cloudflare Workers
// Handles WebRTC signaling (SDP offer/answer exchange) via WebSocket
// Deploy: wrangler deploy

import { Hono } from 'hono';
import { handle } from 'hono/cloudflare-workers';

// Types
interface SignalingMessage {
  type: 'offer' | 'answer' | 'ice-candidate' | 'join' | 'leave' | 'ready';
  sessionId: string;
  peerId: string;
  payload?: any;
}

interface Session {
  id: string;
  streamer?: WebSocket;
  viewers: Map<string, WebSocket>;
  offer?: RTCSessionDescriptionInit;
  answer?: string;
  answerResolve?: (answer: string) => void;
  createdAt: number;
}

interface Env {
  // Set via wrangler secret put
  TURN_USERNAME?: string;
  TURN_PASSWORD?: string;
  TURN_HOST?: string;
}

// Durable Object for session state (scales better than in-memory)
export class SignalingSession implements DurableObject {
  private state: DurableObjectState;
  private sessions: Map<string, Session> = new Map();
  private env: Env;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;

    // Load persisted sessions
    this.state.blockConcurrencyWhile(async () => {
      const stored = await this.state.storage.get<Map<string, Session>>('sessions');
      if (stored) this.sessions = stored;
    });
  }

  private async persist() {
    try {
      await this.state.storage.put('sessions', this.sessions);
    } catch (e) {
      console.error('Failed to persist session:', e);
    }
  }

  private getTurnConfig() {
    if (!this.env.TURN_HOST) return null;
    return {
      iceServers: [
        { urls: `stun:stun.l.google.com:19302` },
        {
          urls: `turn:${this.env.TURN_HOST}?transport=udp`,
          username: this.env.TURN_USERNAME,
          credential: this.env.TURN_PASSWORD
        },
        {
          urls: `turn:${this.env.TURN_HOST}?transport=tcp`,
          username: this.env.TURN_USERNAME,
          credential: this.env.TURN_PASSWORD
        }
      ]
    };
  }

  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get('Upgrade');
    const url = new URL(request.url);

    // Handle WHIP (HTTP-based WebRTC) requests
    if (url.pathname === '/whip' && request.method === 'POST') {
      return this.handleWhip(request, url);
    }

    if (upgradeHeader !== 'websocket') {
      return new Response('Expected WebSocket', { status: 400 });
    }

    const sessionId = url.searchParams.get('sessionId');
    const peerId = url.searchParams.get('peerId') || crypto.randomUUID();
    const role = url.searchParams.get('role'); // 'streamer' | 'viewer'

    if (!sessionId) {
      return new Response('Missing sessionId', { status: 400 });
    }

    const [client, server] = Object.values(new WebSocketPair());

    server.accept();

    // Handle session in background
    this.handleConnection(server, sessionId, peerId, role).catch(console.error);

    return new Response(null, { status: 101, webSocket: client });
  }

  private async handleWhip(request: Request, url: URL): Promise<Response> {
    const sessionId = url.searchParams.get('sessionId');
    if (!sessionId) {
      return new Response('Missing sessionId', { status: 400 });
    }

    const body = await request.text();
    if (!body || !body.trim()) {
      return new Response('Empty SDP body', { status: 400 });
    }

    console.log(`[${sessionId}] WHIP offer received`);

    // Get or create session
    let session = this.sessions.get(sessionId);
    if (!session) {
      session = {
        id: sessionId,
        viewers: new Map(),
        createdAt: Date.now()
      };
      this.sessions.set(sessionId, session);
    }

    // Store the offer for late-joining viewers
    session.offer = { type: 'offer', sdp: body };
    await this.persist();

    // Forward offer to all viewers
    for (const [viewerId, viewerWs] of session.viewers) {
      if (viewerWs.readyState === WebSocket.OPEN) {
        viewerWs.send(JSON.stringify({
          type: 'offer',
          sessionId,
          peerId: viewerId,
          payload: session.offer
        }));
      }
    }

    // Wait for an answer from a viewer (with timeout)
    const answerSdp = await this.waitForAnswer(sessionId, 30000);

    if (!answerSdp) {
      console.error(`[${sessionId}] No answer received from viewers within timeout`);
      return new Response('No viewer answered', { status: 408 });
    }

    console.log(`[${sessionId}] WHIP returning answer`);
    return new Response(answerSdp, {
      status: 200,
      headers: { 'Content-Type': 'application/sdp' }
    });
  }

  private waitForAnswer(sessionId: string, timeoutMs: number): Promise<string | null> {
    return new Promise((resolve) => {
      const session = this.sessions.get(sessionId);
      if (!session) {
        resolve(null);
        return;
      }

      // Check if we already have an answer (race condition)
      if (session.answer) {
        resolve(session.answer);
        return;
      }

      const timeout = setTimeout(() => {
        // Clean up the listener
        session.answerResolve = undefined;
        resolve(null);
      }, timeoutMs);

      // Store resolver to be called when answer arrives
      session.answerResolve = (answer: string) => {
        clearTimeout(timeout);
        session.answer = undefined;
        session.answerResolve = undefined;
        resolve(answer);
      };
    });
  }

  private async handleConnection(
    ws: WebSocket,
    sessionId: string,
    peerId: string,
    role?: string
  ) {
    // Get or create session
    let session = this.sessions.get(sessionId);
    if (!session) {
      session = {
        id: sessionId,
        viewers: new Map(),
        createdAt: Date.now()
      };
      this.sessions.set(sessionId, session);
      this.persist();
    }

    // Register peer
    if (role === 'streamer') {
      // Always allow new streamer to replace old one (old one is likely dead)
      if (session.streamer) {
        // Force close old streamer regardless of state
        try {
          session.streamer.close(1000, 'Replaced by new streamer');
        } catch (e) {
          // Ignore errors closing stale connection
        }
      }
      session.streamer = ws;
      // Clear any stale offer from previous streamer session
      session.offer = undefined;

      // Send TURN config to streamer
      const turnConfig = this.getTurnConfig();
      if (turnConfig) {
        ws.send(JSON.stringify({ type: 'turn-config', payload: turnConfig }));
      }
    } else {
      session.viewers.set(peerId, ws);

      // Send TURN config to viewer
      const turnConfig = this.getTurnConfig();
      if (turnConfig) {
        ws.send(JSON.stringify({ type: 'turn-config', payload: turnConfig }));
      }

      // If offer already exists, send to late-joining viewer
      if (session.offer) {
        console.log(`[${sessionId}] Late-joining viewer ${peerId}, sending stored offer`);
        ws.send(JSON.stringify({
          type: 'offer',
          sessionId,
          peerId,
          payload: session.offer
        }));
      } else {
        console.log(`[${sessionId}] Viewer ${peerId} joined, no offer yet (viewers: ${session.viewers.size})`);
      }
    }

    // Send current session state
    ws.send(JSON.stringify({
      type: 'session-state',
      sessionId,
      peerId,
      payload: {
        hasOffer: !!session.offer,
        viewerCount: session.viewers.size,
        turnConfig: this.getTurnConfig()
      }
    }));

    // Message handler
    ws.addEventListener('message', (event) => {
      try {
        const msg: SignalingMessage = JSON.parse(event.data as string);
        this.handleMessage(session, sessionId, peerId, role, msg, ws).catch(console.error);
      } catch (e) {
        console.error('Invalid message:', e);
      }
    });

    // Close handler
    ws.addEventListener('close', () => {
      this.handleDisconnect(session, sessionId, peerId, role);
    });
  }

  private async handleMessage(
    session: Session,
    sessionId: string,
    peerId: string,
    role: string | undefined,
    msg: SignalingMessage,
    ws: WebSocket
  ) {
    switch (msg.type) {
      case 'offer':
        // Streamer sends offer
        if (role !== 'streamer') {
          ws.send(JSON.stringify({ type: 'error', message: 'Only streamer can send offer' }));
          return;
        }
        console.log(`[${sessionId}] Received offer from streamer ${peerId}, viewers: ${session.viewers.size}`);
        session.offer = msg.payload;
        await this.persist();
        console.log(`[${sessionId}] Offer persisted, forwarding to ${session.viewers.size} viewers`);

        // Forward to all viewers
        for (const [viewerId, viewerWs] of session.viewers) {
          if (viewerWs.readyState === WebSocket.OPEN) {
            viewerWs.send(JSON.stringify({
              type: 'offer',
              sessionId,
              peerId: viewerId,
              payload: msg.payload
            }));
          }
        }
        break;

      case 'answer':
        // Viewer sends answer
        if (role === 'streamer') {
          ws.send(JSON.stringify({ type: 'error', message: 'Streamer cannot send answer' }));
          return;
        }
        // Forward to streamer (for WebSocket-based streamers)
        if (session.streamer?.readyState === WebSocket.OPEN) {
          session.streamer.send(JSON.stringify({
            type: 'answer',
            sessionId,
            peerId,
            payload: msg.payload
          }));
        }
        console.log(`[${sessionId}] Answer from viewer ${peerId} forwarded to streamer`);

        // Also resolve WHIP promise if waiting
        if (session.answerResolve && msg.payload?.sdp) {
          session.answerResolve(msg.payload.sdp);
        } else if (session.answerResolve) {
          session.answer = msg.payload?.sdp || msg.payload;
        }
        break;

      case 'ice-candidate':
        // Forward ICE candidates
        const targetWs = role === 'streamer'
          ? Array.from(session.viewers.values()).find(v => v.readyState === WebSocket.OPEN)
          : session.streamer;

        if (targetWs?.readyState === WebSocket.OPEN) {
          targetWs.send(JSON.stringify({
            type: 'ice-candidate',
            sessionId,
            peerId,
            payload: msg.payload
          }));
        }
        break;

      case 'ready':
        // Peer is ready for more candidates
        console.log(`[${sessionId}] Peer ${peerId} (${role}) ready`);
        break;

      case 'leave':
        this.handleDisconnect(session, sessionId, peerId, role);
        break;
    }
  }

  private handleDisconnect(session: Session, sessionId: string, peerId: string, role: string | undefined) {
    if (role === 'streamer') {
      session.streamer = undefined;
      // Notify all viewers streamer left
      for (const [viewerId, viewerWs] of session.viewers) {
        if (viewerWs.readyState === WebSocket.OPEN) {
          viewerWs.send(JSON.stringify({ type: 'streamer-left', sessionId }));
          viewerWs.close(1000, 'Streamer disconnected');
        }
      }
      session.viewers.clear();
      console.log(`[${sessionId}] Streamer disconnected, session ended`);
    } else {
      session.viewers.delete(peerId);
      console.log(`[${sessionId}] Viewer ${peerId} disconnected (${session.viewers.size} remaining)`);
    }

    // Clean up empty sessions after 5 min
    if (!session.streamer && session.viewers.size === 0) {
      setTimeout(() => {
        const current = this.sessions.get(sessionId);
        if (current && !current.streamer && current.viewers.size === 0) {
          this.sessions.delete(sessionId);
          this.persist();
          console.log(`[${sessionId}] Session cleaned up`);
        }
      }, 5 * 60 * 1000);
    }

    this.persist();
  }
}

// HTTP API for session management
const app = new Hono<{ Bindings: Env }>();

app.get('/api/health', (c) => c.json({ status: 'ok', timestamp: Date.now() }));

app.get('/api/turn-config', (c) => {
  const env = c.env;
  if (!env.TURN_HOST) {
    return c.json({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  }
  return c.json({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: `turn:${env.TURN_HOST}?transport=udp`, username: env.TURN_USERNAME, credential: env.TURN_PASSWORD },
      { urls: `turn:${env.TURN_HOST}?transport=tcp`, username: env.TURN_USERNAME, credential: env.TURN_PASSWORD }
    ]
  });
});

app.post('/whip', async (c) => {
  const sessionId = c.req.query('sessionId');
  if (!sessionId) {
    return c.json({ error: 'Missing sessionId' }, 400);
  }

  const body = await c.req.text();
  if (!body || !body.trim()) {
    return c.json({ error: 'Empty SDP body' }, 400);
  }

  const id = c.env.SIGNALING.idFromName(sessionId);
  const stub = c.env.SIGNALING.get(id);

  // Forward WHIP request to Durable Object
  const response = await stub.fetch(new Request(`https://internal/whip?sessionId=${sessionId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/sdp' },
    body,
  }));

  const answerSdp = await response.text();
  if (!response.ok) {
    return c.json({ error: answerSdp }, response.status);
  }

  return c.body(answerSdp, 200, { 'Content-Type': 'application/sdp' });
});

app.post('/whip', async (c) => {
  const sessionId = c.req.query('sessionId');
  if (!sessionId) {
    return c.json({ error: 'Missing sessionId' }, 400);
  }

  const body = await c.req.text();
  if (!body || !body.trim()) {
    return c.json({ error: 'Empty SDP body' }, 400);
  }

  const id = c.env.SIGNALING.idFromName(sessionId);
  const stub = c.env.SIGNALING.get(id);

  // Forward WHIP request to Durable Object
  const response = await stub.fetch(new Request(`https://internal/whip?sessionId=${sessionId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/sdp' },
    body,
  }));

  const answerSdp = await response.text();
  if (!response.ok) {
    return c.json({ error: answerSdp }, response.status);
  }

  return c.body(answerSdp, 200, { 'Content-Type': 'application/sdp' });
});

app.post('/api/sessions', async (c) => {
  const sessionId = crypto.randomUUID();
  const id = c.env.SIGNALING.idFromName(sessionId);
  const stub = c.env.SIGNALING.get(id);
  await stub.fetch(new Request(`https://internal/session/${sessionId}`));
  return c.json({ sessionId, wsUrl: `wss://${new URL(c.req.url).host}/ws?sessionId=${sessionId}` });
});

export default {
  fetch: (request: Request, env: Env, ctx: ExecutionContext) => {
    // Route WebSocket to Durable Object
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      const sessionId = url.searchParams.get('sessionId') || 'default';
      const id = env.SIGNALING.idFromName(sessionId);
      const stub = env.SIGNALING.get(id);
      return stub.fetch(request);
    }
    return app.fetch(request, env, ctx);
  }
} satisfies ExportedHandler<Env>;

// Durable Object binding
declare module '@cloudflare/workers-types' {
  interface Env {
    SIGNALING: DurableObjectNamespace<SignalingSession>;
  }
}