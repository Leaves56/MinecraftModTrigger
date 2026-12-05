import { useState, useEffect, useRef } from 'react';

interface SignalingMessage {
  type: 'offer' | 'answer' | 'ice-candidate' | 'turn-config' | 'session-state' | 'error' | 'streamer-left';
  sessionId: string;
  peerId: string;
  payload?: any;
}

export const CapturePage: React.FC = () => {
  const [sessionId, setSessionId] = useState<string>('');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'capturing' | 'error'>('idle');
  const [error, setError] = useState<string>('');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [peerConnection, setPeerConnection] = useState<RTCPeerConnection | null>(null);
  const [websocket, setWebsocket] = useState<WebSocket | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const peerIdRef = useRef<string>(crypto.randomUUID());

  // Get sessionId from URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('sessionId');
    if (id) {
      setSessionId(id);
      connect();
    } else {
      setError('No sessionId in URL. Open this page from the Minecraft Mod Trigger app.');
      setStatus('error');
    }
  }, []);

  const connect = async () => {
    if (!sessionId) return;

    setStatus('connecting');
    setError('');

    try {
      // Connect to signaling server
      const wsUrl = `wss://mmt-signaling.your-subdomain.workers.dev/ws?sessionId=${sessionId}&role=streamer&peerId=${peerIdRef.current}`;
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.log('Connected to signaling server');
      };

      ws.onmessage = async (event) => {
        const msg: SignalingMessage = JSON.parse(event.data);
        await handleSignalingMessage(msg);
      };

      ws.onerror = (err) => {
        console.error('WebSocket error:', err);
        setError('Failed to connect to signaling server');
        setStatus('error');
      };

      ws.onclose = () => {
        console.log('WebSocket closed');
        if (status === 'capturing') {
          setError('Connection lost');
          setStatus('error');
        }
      };

      setWebsocket(ws);
    } catch (e) {
      setError(`Connection failed: ${e instanceof Error ? e.message : 'Unknown error'}`);
      setStatus('error');
    }
  };

  const handleSignalingMessage = async (msg: SignalingMessage) => {
    const pc = peerConnection;
    if (!pc) return;

    switch (msg.type) {
      case 'turn-config':
        // TURN config is already applied during PC creation
        break;

      case 'offer':
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          websocket?.send(JSON.stringify({
            type: 'answer',
            sessionId,
            peerId: peerIdRef.current,
            payload: answer
          }));
        } catch (e) {
          console.error('Offer handling failed:', e);
        }
        break;

      case 'ice-candidate':
        try {
          if (msg.payload) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.payload));
          }
        } catch (e) {
          console.error('ICE candidate failed:', e);
        }
        break;

      case 'streamer-left':
        setError('Viewer disconnected');
        setStatus('error');
        cleanup();
        break;

      case 'error':
        setError(msg.payload?.message || 'Signaling error');
        setStatus('error');
        break;
    }
  };

  const startCapture = async () => {
    try {
      // Request screen capture - user must select Minecraft window
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          // cursor: 'always', // Not in MediaTrackConstraints type
          displaySurface: 'window',
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30 }
        },
        audio: false
      });

      setLocalStream(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.classList.add('visible');
      }

      // Create PeerConnection
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          // TURN servers would be added here from turn-config message
        ]
      });

      // Add video track
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        pc.addTrack(videoTrack, stream);
      }

      // Handle ICE candidates
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          websocket?.send(JSON.stringify({
            type: 'ice-candidate',
            sessionId,
            peerId: peerIdRef.current,
            payload: event.candidate.toJSON()
          }));
        }
      };

      // Handle connection state
      pc.onconnectionstatechange = () => {
        console.log('Connection state:', pc.connectionState);
        if (pc.connectionState === 'connected') {
          setStatus('capturing');
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
          setError('Connection failed');
          setStatus('error');
        }
      };

      setPeerConnection(pc);

      // Create and send offer
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      websocket?.send(JSON.stringify({
        type: 'offer',
        sessionId,
        peerId: peerIdRef.current,
        payload: offer
      }));

      // Handle stream end
      stream.getVideoTracks()[0].onended = () => {
        cleanup();
        setError('Screen capture stopped');
        setStatus('error');
      };

    } catch (e) {
      if (e instanceof Error && e.name === 'NotAllowedError') {
        setError('Screen capture permission denied. Please allow and try again.');
      } else {
        setError(`Capture failed: ${e instanceof Error ? e.message : 'Unknown error'}`);
      }
      setStatus('error');
    }
  };

  const cleanup = () => {
    if (localStream) {
      localStream.getTracks().forEach(t => t.stop());
      setLocalStream(null);
    }
    if (peerConnection) {
      peerConnection.close();
      setPeerConnection(null);
    }
    if (websocket) {
      websocket.close();
      setWebsocket(null);
    }
    if (videoRef.current) {
      videoRef.current.classList.remove('visible');
    }
  };

  useEffect(() => {
    return () => cleanup();
  }, []);

  return (
    <div className="container">
      <h1>Minecraft Screen Share</h1>
      <p className="subtitle">Share your Minecraft window with friends</p>

      <div className="card">
        <div className={`status ${status === 'capturing' ? 'capturing' : status === 'connecting' ? 'waiting' : status === 'error' ? 'error' : 'waiting'}`}>
          <span className={`dot ${status === 'capturing' ? 'pulse' : ''}`}></span>
          {status === 'idle' && 'Ready to start'}
          {status === 'connecting' && 'Connecting to signaling server...'}
          {status === 'capturing' && 'Live - Streaming Minecraft'}
          {status === 'error' && 'Error'}
        </div>

        {sessionId && (
          <div className="info">
            Session: <span className="session-id">{sessionId}</span>
          </div>
        )}

        {error && (
          <div className="status error">
            <span className="dot"></span>
            {error}
          </div>
        )}

        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
        />

        {(() => {
          // Compute button props before JSX to avoid TypeScript narrowing issues
          const isIdleOrError = status === 'idle' || status === 'error';
          const isCapturing = status === 'capturing';
          const isConnecting = status === 'connecting';

          if (isIdleOrError) {
            return (
              <button className="primary" onClick={startCapture} disabled={isConnecting}>
                {isConnecting ? 'Connecting...' : 'Start Screen Share'}
              </button>
            );
          } else if (isCapturing) {
            return (
              <button className="secondary" onClick={cleanup}>
                Stop Screen Share
              </button>
            );
          } else {
            return <button className="primary" disabled>Connecting...</button>;
          }
        })()}

        <div className="info">
          <strong>Instructions:</strong>
          <br />
          1. Click "Start Screen Share"
          <br />
          2. In the browser dialog, select <strong>Window</strong> → choose <strong>Minecraft</strong>
          <br />
          3. Click <strong>Share</strong>
          <br />
          4. Your gameplay is now streaming!
        </div>
      </div>
    </div>
  );
};