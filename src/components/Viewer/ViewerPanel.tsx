import React, { useState, useEffect, useRef } from 'react';
import { useViewer } from '../../hooks/useViewer';
import { Card, CardBody, Button, Badge, Input, Modal } from '../UI';
import './ViewerPanel.css';

export const ViewerPanel: React.FC = () => {
  const {
    isConnected,
    sessionId,
    error,
    connectionState,
    connectToSession,
    disconnect,
    videoRef,
  } = useViewer();

  const [sessionIdInput, setSessionIdInput] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const handleConnect = async () => {
    if (!sessionIdInput.trim()) return;
    setConnecting(true);
    try {
      await connectToSession(sessionIdInput.trim());
    } catch (err) {
      console.error('Failed to connect:', err);
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      disconnect();
      setSessionIdInput('');
    } catch (err) {
      console.error('Failed to disconnect:', err);
    } finally {
      setDisconnecting(false);
    }
  };

  const getConnectionStateLabel = () => {
    switch (connectionState) {
      case 'connecting': return 'Connecting...';
      case 'waiting_offer': return 'Waiting for streamer...';
      case 'connected': return 'Connected';
      case 'disconnected': return 'Disconnected';
      case 'failed': return 'Failed';
      default: return connectionState;
    }
  };

  const getConnectionStateVariant = () => {
    switch (connectionState) {
      case 'connected': return 'success';
      case 'connecting':
      case 'waiting_offer': return 'warning';
      case 'failed': return 'danger';
      case 'disconnected': return 'default';
      default: return 'default';
    }
  };

  return (
    <div className="viewer-panel">
      <div className="page-header">
        <div>
          <h1>Watch Friend's Stream</h1>
          <p>Connect to a friend's Minecraft session and watch their screen live</p>
        </div>
      </div>

      <Card>
        <CardBody>
          <div className="viewer-status">
            <Badge variant={getConnectionStateVariant()} dot>
              {getConnectionStateLabel()}
            </Badge>
            {sessionId && <span className="session-id">Session: {sessionId.slice(0, 8)}...</span>}
          </div>

          <div className="video-container">
            {isConnected ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                className="viewer-video"
              />
            ) : connectionState === 'waiting_offer' ? (
              <div className="video-placeholder waiting-offer">
                <div className="spinner"></div>
                <p>Waiting for streamer to start...</p>
                <p className="placeholder-hint">Your friend needs to launch Minecraft with the injected mod</p>
                <p className="placeholder-hint">The stream will appear here once they're in-game</p>
              </div>
            ) : (
              <div className="video-placeholder">
                <span className="placeholder-icon">👁️</span>
                <p>Enter a session ID and click "Connect" to watch your friend's stream</p>
                <p className="placeholder-hint">Your friend gets the session ID when they launch Minecraft with the injected mod</p>
              </div>
            )}
          </div>

          <div className="controls">
            {!isConnected ? (
              <div className="connect-form">
                <Input
                  type="text"
                  value={sessionIdInput}
                  onChange={(e) => setSessionIdInput(e.target.value)}
                  placeholder="Enter session ID from friend"
                  onKeyDown={(e) => e.key === 'Enter' && handleConnect()}
                />
                <Button
                  variant="primary"
                  size="lg"
                  onClick={handleConnect}
                  loading={connecting}
                  leftIcon={<span>🔗</span>}
                >
                  {connecting ? 'Connecting...' : 'Connect'}
                </Button>
              </div>
            ) : (
              <Button
                variant="danger"
                size="lg"
                onClick={handleDisconnect}
                loading={disconnecting}
                leftIcon={<span>⏹️</span>}
              >
                {disconnecting ? 'Disconnecting...' : 'Disconnect'}
              </Button>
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
              <li>Your friend launches Minecraft with the injected mod</li>
              <li>The mod automatically starts streaming their screen to Cloudflare</li>
              <li>They share the session ID with you (shown in Discord notification)</li>
              <li>Enter the session ID here and click Connect</li>
              <li>Watch their screen live in this window - no browser needed!</li>
            </ul>
          </div>
        </CardBody>
      </Card>
    </div>
  );
};