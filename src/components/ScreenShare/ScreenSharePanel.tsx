import React, { useState, useEffect, useRef } from 'react';
import { useScreenShare } from '../../hooks/useScreenShare';
import { Card, CardBody, Button, Badge, Modal } from '../UI';
import './ScreenSharePanel.css';

export const ScreenSharePanel: React.FC = () => {
  const {
    isActive,
    sessionId,
    localStream,
    error,
    startScreenShare,
    stopScreenShare,
    shareScreen
  } = useScreenShare();

  const [showViewerModal, setShowViewerModal] = useState(false);
  const [viewerUrl, setViewerUrl] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    if (localStream && videoRef.current) {
      videoRef.current.srcObject = localStream;
      videoRef.current.play().catch(console.error);
    }
  }, [localStream]);

  const handleStart = async () => {
    setStarting(true);
    try {
      await startScreenShare();
    } catch (err) {
      console.error('Failed to start screen share:', err);
    } finally {
      setStarting(false);
    }
  };

  const handleStop = async () => {
    setStopping(true);
    try {
      await stopScreenShare();
    } catch (err) {
      console.error('Failed to stop screen share:', err);
    } finally {
      setStopping(false);
    }
  };

  const handleShare = async () => {
    try {
      const url = await shareScreen();
      if (url) {
        setViewerUrl(url);
        setShowViewerModal(true);
      }
    } catch (err) {
      console.error('Failed to create share URL:', err);
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(viewerUrl);
    alert('Viewer URL copied to clipboard!');
  };

  return (
    <div className="screen-share-panel">
      <div className="page-header">
        <div>
          <h1>Screen Share</h1>
          <p>Share your entire desktop with friends via WebRTC</p>
        </div>
      </div>

      <Card>
        <CardBody>
          <div className="screen-share-status">
            <Badge variant={isActive ? 'success' : 'default'} dot>
              {isActive ? 'Live' : 'Offline'}
            </Badge>
            {sessionId && <span className="session-id">Session: {sessionId.slice(0, 8)}...</span>}
          </div>

          <div className="video-container">
            {isActive && localStream ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                className="preview-video"
                muted
              />
            ) : (
              <div className="video-placeholder">
                <span className="placeholder-icon">🖥️</span>
                <p>Click "Start Screen Share" to begin capturing your entire desktop</p>
                <p className="placeholder-hint">Captures the primary monitor - share any window or app</p>
              </div>
            )}
          </div>

          <div className="controls">
            {!isActive ? (
              <Button
                variant="primary"
                size="lg"
                onClick={handleStart}
                loading={starting}
                leftIcon={<span>🎮</span>}
              >
                {starting ? 'Starting...' : 'Start Screen Share'}
              </Button>
            ) : (
              <div className="active-controls">
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={handleShare}
                  leftIcon={<span>🔗</span>}
                >
                  Get Share Link
                </Button>
                <Button
                  variant="danger"
                  size="lg"
                  onClick={handleStop}
                  loading={stopping}
                  leftIcon={<span>⏹️</span>}
                >
                  {stopping ? 'Stopping...' : 'Stop Screen Share'}
                </Button>
              </div>
            )}
          </div>

          {error && (
            <div className="error-message" role="alert">
              <span>⚠</span>
              <span>{error}</span>
            </div>
          )}

          <div className="info-box">
            <h4>How it works:</h4>
            <ul>
              <li>Uses Windows Desktop Duplication API for high-performance capture</li>
              <li>Captures your entire primary monitor (all windows, apps, desktop)</li>
              <li>Streams via WebRTC for low-latency peer-to-peer connection</li>
              <li>Share the generated link with friends - they can watch in any browser</li>
              <li>No additional software required for viewers</li>
            </ul>
          </div>
        </CardBody>
      </Card>

      {/* Viewer Modal */}
      <Modal
        isOpen={showViewerModal}
        onClose={() => setShowViewerModal(false)}
        title="Share Link"
        size="md"
      >
        <div className="viewer-modal">
          <p>Send this link to your friends so they can watch your gameplay:</p>
          <div className="viewer-url-container">
            <input
              type="text"
              value={viewerUrl}
              readOnly
              className="viewer-url-input"
            />
            <Button variant="secondary" onClick={copyToClipboard} leftIcon={<span>📋</span>}>
              Copy
            </Button>
          </div>
          <p className="viewer-hint">Viewers can open this link in any modern browser</p>
          <div className="modal-actions">
            <Button variant="primary" onClick={() => setShowViewerModal(false)}>
              Done
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};