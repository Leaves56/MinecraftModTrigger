import { useState, useCallback, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen, UnlistenFn } from '@tauri-apps/api/event';

export interface ViewerState {
  isConnected: boolean;
  sessionId: string | null;
  remoteStream: MediaStream | null;
  error: string | null;
  connectionState: 'disconnected' | 'connecting' | 'waiting_offer' | 'connected' | 'failed';
}

export function useViewer() {
  const [state, setState] = useState<ViewerState>({
    isConnected: false,
    sessionId: null,
    remoteStream: null,
    error: null,
    connectionState: 'disconnected',
  });

  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaSourceRef = useRef<MediaSource | null>(null);
  const sourceBufferRef = useRef<SourceBuffer | null>(null);
  const unlistenRef = useRef<UnlistenFn | null>(null);
  const frameQueueRef = useRef<ArrayBuffer[]>([]);
  const isProcessingRef = useRef(false);

  const initializeMediaSource = useCallback(() => {
    if (videoRef.current && !mediaSourceRef.current) {
      const mediaSource = new MediaSource();
      mediaSourceRef.current = mediaSource;
      videoRef.current.src = URL.createObjectURL(mediaSource);

      mediaSource.addEventListener('sourceopen', () => {
        if (mediaSource.readyState === 'open') {
          const sourceBuffer = mediaSource.addSourceBuffer('video/webm; codecs="vp8"');
          sourceBufferRef.current = sourceBuffer;

          sourceBuffer.addEventListener('updateend', () => {
            isProcessingRef.current = false;
            processFrameQueue();
          });

          processFrameQueue();
        }
      });
    }
  }, []);

  const processFrameQueue = useCallback(() => {
    if (isProcessingRef.current || !sourceBufferRef.current || frameQueueRef.current.length === 0) {
      return;
    }

    if (sourceBufferRef.current.updating) {
      return;
    }

    isProcessingRef.current = true;
    const frame = frameQueueRef.current.shift();
    if (frame) {
      try {
        sourceBufferRef.current!.appendBuffer(frame);
      } catch (e) {
        console.error('[Viewer] Failed to append buffer:', e);
        isProcessingRef.current = false;
        processFrameQueue();
      }
    } else {
      isProcessingRef.current = false;
    }
  }, []);

  // Handle "waiting for offer" state
  const handleWaitingOffer = useCallback(() => {
    console.log('[Viewer] Waiting for offer from streamer...');
    setState(prev => ({ ...prev, connectionState: 'waiting_offer' }));
  }, []);

  const handleFrame = useCallback((event: any) => {
    const frame = event.payload as { data: number[]; width: number; height: number; timestamp: number };
    if (frame.data && frame.data.length > 0) {
      // Convert to ArrayBuffer and queue for MediaSource
      const buffer = new Uint8Array(frame.data).buffer;
      frameQueueRef.current.push(buffer);
      processFrameQueue();
    }
  }, [processFrameQueue]);

  const connectToSession = useCallback(async (sessionId: string) => {
    try {
      setState(prev => ({ ...prev, error: null, connectionState: 'connecting' }));

      // Initialize MediaSource for video playback
      initializeMediaSource();

      // Start viewer via Tauri command (connects to signaling from Rust)
      const response = await invoke<{ success: boolean; message: string }>('start_viewer', {
        request: { session_id: sessionId },
      });

      if (!response.success) {
        throw new Error(response.message);
      }

      // Listen for viewer events from Rust backend
      const unlistenConnected = await listen('viewer-connected', () => {
        console.log('[Viewer] Connected to stream');
        setState(prev => ({ ...prev, isConnected: true, connectionState: 'connected' }));
      });

      const unlistenDisconnected = await listen('viewer-disconnected', (event) => {
        console.log('[Viewer] Disconnected:', event.payload);
        setState(prev => ({
          ...prev,
          isConnected: false,
          connectionState: 'disconnected',
          error: event.payload as string || 'Streamer disconnected'
        }));
      });

      const unlistenError = await listen('viewer-error', (event) => {
        console.error('[Viewer] Error:', event.payload);
        setState(prev => ({
          ...prev,
          error: event.payload as string,
          connectionState: 'failed'
        }));
      });

      const unlistenFrame = await listen('viewer-frame', handleFrame);

      // Listen for "waiting for offer" state
      const unlistenWaitingOffer = await listen('viewer-waiting-offer', handleWaitingOffer);

      // Store unlisten functions
      unlistenRef.current = () => {
        unlistenConnected();
        unlistenDisconnected();
        unlistenError();
        unlistenFrame();
        unlistenWaitingOffer();
      };

      setState(prev => ({
        ...prev,
        sessionId,
        connectionState: 'connecting',
      }));

    } catch (err) {
      const error = err instanceof Error ? err.message : 'Failed to connect to session';
      setState(prev => ({ ...prev, error, connectionState: 'failed' }));
      throw err;
    }
  }, [initializeMediaSource, handleFrame]);

  const disconnect = useCallback(async () => {
    if (state.sessionId) {
      try {
        await invoke('stop_viewer', { request: { session_id: state.sessionId } });
      } catch (err) {
        console.error('[Viewer] Failed to stop viewer:', err);
      }
    }

    // Cleanup event listeners
    if (unlistenRef.current) {
      unlistenRef.current();
      unlistenRef.current = null;
    }

    // Cleanup MediaSource
    if (videoRef.current) {
      videoRef.current.src = '';
      videoRef.current.load();
    }
    if (mediaSourceRef.current) {
      try {
        mediaSourceRef.current.endOfStream();
      } catch (e) {
        // Ignore
      }
      mediaSourceRef.current = null;
    }
    sourceBufferRef.current = null;
    frameQueueRef.current = [];
    isProcessingRef.current = false;

    setState({
      isConnected: false,
      sessionId: null,
      remoteStream: null,
      error: null,
      connectionState: 'disconnected',
    });
  }, [state.sessionId]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    ...state,
    videoRef,
    connectToSession,
    disconnect,
  };
}