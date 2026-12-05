import { useState, useCallback, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';

export interface ScreenShareState {
  isActive: boolean;
  sessionId: string | null;
  peerConnection: RTCPeerConnection | null;
  localStream: MediaStream | null;
  error: string | null;
}

export function useScreenShare() {
  const [state, setState] = useState<ScreenShareState>({
    isActive: false,
    sessionId: null,
    peerConnection: null,
    localStream: null,
    error: null,
  });

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);

  const startScreenShare = useCallback(async () => {
    try {
      setState(prev => ({ ...prev, error: null }));

      // Start capture on backend (captures entire desktop)
      const response = await invoke<{ session_id: string; message: string }>('start_screen_share', {
        _unused: 'desktop',
      });

      const sessionId = response.session_id;

      // Create WebRTC peer connection
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });

      peerConnectionRef.current = pc;

      // Handle incoming video track
      pc.ontrack = (event) => {
        const stream = event.streams[0];
        setState(prev => ({ ...prev, localStream: stream }));
      };

      // Create offer
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      // Send offer to backend and get answer
      const answerResponse = await invoke<{ answer_sdp: string }>('create_webrtc_answer', {
        sessionId,
        offerSdp: offer.sdp || '',
      });

      const answer = {
        type: 'answer' as RTCSdpType,
        sdp: answerResponse.answer_sdp,
      };

      await pc.setRemoteDescription(answer);

      setState(prev => ({
        ...prev,
        isActive: true,
        sessionId,
        peerConnection: pc,
      }));

      return sessionId;
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Failed to start screen share';
      setState(prev => ({ ...prev, error }));
      throw err;
    }
  }, []);

  const stopScreenShare = useCallback(async () => {
    try {
      if (state.sessionId) {
        await invoke('stop_screen_share', { sessionId: state.sessionId });
      }

      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
        peerConnectionRef.current = null;
      }

      setState({
        isActive: false,
        sessionId: null,
        peerConnection: null,
        localStream: null,
        error: null,
      });
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Failed to stop screen share';
      setState(prev => ({ ...prev, error }));
      throw err;
    }
  }, [state.sessionId]);

  const shareScreen = useCallback(async () => {
    if (!state.localStream) return '';

    try {
      // For WebRTC, we don't create a blob URL - the stream is already available via peer connection
      // Return a placeholder URL that represents the session
      return `webrtc://session/${state.sessionId}`;
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Failed to create share URL';
      setState(prev => ({ ...prev, error }));
      throw err;
    }
  }, [state.localStream, state.sessionId]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
      }
    };
  }, []);

  return {
    ...state,
    startScreenShare,
    stopScreenShare,
    shareScreen,
  };
}