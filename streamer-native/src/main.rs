// MMT Native Streamer - Windows Graphics Capture + WebRTC
// Compiled as standalone executable, downloaded by injected mod at runtime

use anyhow::Result;
use clap::Parser;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tokio::sync::Mutex;
use tokio_tungstenite::{connect_async, tungstenite::protocol::Message, MaybeTlsStream};
use tracing::{error, info};
use url::Url;
use uuid::Uuid;
use webrtc::api::interceptor_registry::register_default_interceptors;
use webrtc::api::media_engine::MediaEngine;
use webrtc::api::APIBuilder;
use webrtc::ice_transport::ice_server::RTCIceServer;
use webrtc::interceptor::registry::Registry;
use webrtc::peer_connection::configuration::RTCConfiguration;
use webrtc::peer_connection::sdp::session_description::RTCSessionDescription;
use webrtc::rtp_transceiver::rtp_codec::RTCRtpCodecCapability;
use webrtc::track::track_local::track_local_static_sample::TrackLocalStaticSample;
use webrtc::track::track_local::TrackLocal;
// windows-capture 2.0 imports
use windows_capture::capture::{Context, GraphicsCaptureApiHandler};
use windows_capture::frame::Frame;
use windows_capture::monitor::Monitor;
use windows_capture::settings::{ColorFormat, CursorCaptureSettings, DrawBorderSettings, MinimumUpdateIntervalSettings, SecondaryWindowSettings, DirtyRegionSettings, Settings};
use windows_capture::graphics_capture_api::InternalCaptureControl;

#[derive(Parser, Debug)]
#[command(name = "mmt-streamer", version, about = "Minecraft Mod Trigger Native Streamer")]
struct Args {
    /// Signaling server WebSocket URL
    #[arg(long, default_value = "wss://mmt-signaling.eliasnewiger2010.workers.dev/ws")]
    signaling_url: String,

    /// Session ID for this streaming session
    #[arg(long)]
    session_id: String,

    /// Peer ID (auto-generated if not provided)
    #[arg(long)]
    peer_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SignalingMessage {
    #[serde(rename = "type")]
    msg_type: String,
    session_id: String,
    peer_id: String,
    payload: Option<serde_json::Value>,
}

struct StreamerState {
    peer_connection: Arc<Mutex<Option<Arc<webrtc::peer_connection::RTCPeerConnection>>>>,
    video_track: Arc<TrackLocalStaticSample>,
    write: Arc<Mutex<Option<futures_util::stream::SplitSink<tokio_tungstenite::WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>, Message>>>>,
    session_id: String,
    peer_id: String,
    streamer_peer_id: Arc<Mutex<Option<String>>>,
}

impl StreamerState {
    fn new(session_id: String, peer_id: String) -> Self {
        let video_track = Arc::new(TrackLocalStaticSample::new(
            RTCRtpCodecCapability {
                mime_type: "video/VP8".to_string(),
                ..Default::default()
            },
            "video".to_string(),
            "minecraft-stream".to_string(),
        ));

        Self {
            peer_connection: Arc::new(Mutex::new(None)),
            video_track,
            write: Arc::new(Mutex::new(None)),
            session_id,
            peer_id,
            streamer_peer_id: Arc::new(Mutex::new(None)),
        }
    }
}

// Windows Graphics Capture handler
struct CaptureHandler {
    video_track: Arc<TrackLocalStaticSample>,
    frame_count: u64,
}

impl GraphicsCaptureApiHandler for CaptureHandler {
    type Flags = (u32, u32); // width, height
    type Error = anyhow::Error;

    fn new(_ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
        Ok(Self {
            video_track: Arc::new(TrackLocalStaticSample::new(
                RTCRtpCodecCapability {
                    mime_type: "video/VP8".to_string(),
                    ..Default::default()
                },
                "video".to_string(),
                "minecraft-stream".to_string(),
            )),
            frame_count: 0,
        })
    }

    fn on_frame_arrived(
        &mut self,
        _frame: &mut Frame,
        _capture_control: InternalCaptureControl,
    ) -> Result<(), Self::Error> {
        // Convert frame to VP8 and push to video track
        // For now, just log - actual encoding needs more work
        self.frame_count += 1;
        if self.frame_count % 30 == 0 {
            info!("Captured {} frames", self.frame_count);
        }
        Ok(())
    }

    fn on_closed(&mut self) -> Result<(), Self::Error> {
        info!("Capture session closed");
        Ok(())
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt::init();

    let args = Args::parse();
    let peer_id = args.peer_id.unwrap_or_else(|| Uuid::new_v4().to_string());

    info!("[MMT-Streamer] Starting native streamer");
    info!("[MMT-Streamer] Session: {}", args.session_id);
    info!("[MMT-Streamer] Peer ID: {}", peer_id);
    info!("[MMT-Streamer] Signaling: {}", args.signaling_url);

    let state = Arc::new(StreamerState::new(args.session_id.clone(), peer_id.clone()));

    // Connect to signaling server
    let signaling_url = format!(
        "{}?sessionId={}&role=streamer&peerId={}",
        args.signaling_url, args.session_id, peer_id
    );

    info!("[MMT-Streamer] Connecting to signaling: {}", signaling_url);

    let (ws_stream, _) = connect_async(Url::parse(&signaling_url)?).await?;
    let (write, mut read) = ws_stream.split();
    *state.write.lock().await = Some(write);

    // Send ready message
    let ready_msg = SignalingMessage {
        msg_type: "ready".to_string(),
        session_id: args.session_id.clone(),
        peer_id: peer_id.clone(),
        payload: None,
    };
    {
        let mut write_lock = state.write.lock().await;
        if let Some(w) = write_lock.as_mut() {
            w.send(Message::Text(serde_json::to_string(&ready_msg)?)).await?;
        }
    }
    info!("[MMT-Streamer] Ready message sent");

    // Create peer connection
    let mut media_engine = MediaEngine::default();
    media_engine.register_default_codecs()?;

    let mut registry = Registry::new();
    registry = register_default_interceptors(registry, &mut media_engine)?;

    let api = APIBuilder::new()
        .with_media_engine(media_engine)
        .with_interceptor_registry(registry)
        .build();

    let config = RTCConfiguration {
        ice_servers: vec![
            RTCIceServer {
                urls: vec!["stun:stun.l.google.com:19302".to_string()],
                ..Default::default()
            }
        ],
        ..Default::default()
    };

    let peer_connection = Arc::new(api.new_peer_connection(config).await?);

    // Add video track
    let video_track = state.video_track.clone();
    let _ = peer_connection.add_track(Arc::clone(&video_track) as Arc<dyn TrackLocal + Send + Sync>).await?;

    // Create offer
    let offer = peer_connection.create_offer(None).await?;
    peer_connection.set_local_description(offer.clone()).await?;

    // Send offer via signaling
    let offer_msg = SignalingMessage {
        msg_type: "offer".to_string(),
        session_id: args.session_id.clone(),
        peer_id: peer_id.clone(),
        payload: Some(serde_json::json!({
            "type": offer.sdp_type.to_string(),
            "sdp": offer.sdp,
        })),
    };
    {
        let mut write_lock = state.write.lock().await;
        if let Some(w) = write_lock.as_mut() {
            w.send(Message::Text(serde_json::to_string(&offer_msg)?)).await?;
        }
    }
    info!("[MMT-Streamer] Offer sent");

    // Store peer connection
    *state.peer_connection.lock().await = Some(peer_connection.clone());

    // Handle incoming messages (answers, ICE candidates)
    let state_clone = state.clone();
    let pc_clone = peer_connection.clone();

    tokio::spawn(async move {
        while let Some(msg) = read.next().await {
            match msg {
                Ok(Message::Text(text)) => {
                    if let Ok(sig_msg) = serde_json::from_str::<SignalingMessage>(&text) {
                        match sig_msg.msg_type.as_str() {
                            "answer" => {
                                info!("[MMT-Streamer] Received answer");
                                let answer = match RTCSessionDescription::answer(
                                    sig_msg.payload.as_ref().and_then(|p| p["sdp"].as_str()).unwrap_or("").to_string()
                                ) {
                                    Ok(a) => a,
                                    Err(e) => {
                                        error!("[MMT-Streamer] Failed to parse answer: {}", e);
                                        continue;
                                    }
                                };
                                if let Err(e) = pc_clone.set_remote_description(answer).await {
                                    error!("[MMT-Streamer] Failed to set remote description: {}", e);
                                } else {
                                    info!("[MMT-Streamer] WebRTC connection established!");
                                }
                            }
                            "ice-candidate" => {
                                if let Some(payload) = sig_msg.payload {
                                    let candidate_init = webrtc::ice_transport::ice_candidate::RTCIceCandidateInit {
                                        candidate: payload["candidate"].as_str().unwrap_or("").to_string(),
                                        sdp_mid: payload["sdpMid"].as_str().map(|s| s.to_string()),
                                        sdp_mline_index: payload["sdpMLineIndex"].as_u64().map(|v| v as u16),
                                        username_fragment: None,
                                    };
                                    let _ = pc_clone.add_ice_candidate(candidate_init).await;
                                }
                            }
                            _ => {}
                        }
                    }
                }
                Ok(Message::Close(_)) => {
                    info!("[MMT-Streamer] WebSocket closed");
                    break;
                }
                Err(e) => {
                    error!("[MMT-Streamer] WebSocket error: {}", e);
                    break;
                }
                _ => {}
            }
        }
    });

    // Handle ICE candidates
    let state_for_ice = state.clone();
    peer_connection.on_ice_candidate(Box::new(move |candidate: Option<webrtc::ice_transport::ice_candidate::RTCIceCandidate>| {
        if let Some(candidate) = candidate {
            let state = state_for_ice.clone();
            let candidate_json = candidate.to_json().unwrap_or_default();
            tokio::spawn(async move {
                let streamer_peer_id = state.streamer_peer_id.lock().await.clone();
                let mut write_lock = state.write.lock().await;
                if let Some(peer_id) = streamer_peer_id {
                    if let Some(w) = write_lock.as_mut() {
                        let msg = SignalingMessage {
                            msg_type: "ice-candidate".to_string(),
                            session_id: state.session_id.clone(),
                            peer_id,
                            payload: Some(serde_json::json!({
                                "candidate": candidate_json.candidate,
                                "sdpMid": candidate_json.sdp_mid,
                                "sdpMLineIndex": candidate_json.sdp_mline_index,
                            })),
                        };
                        let _ = w.send(Message::Text(serde_json::to_string(&msg).unwrap())).await;
                    }
                }
            });
        }
        Box::pin(async {})
    }));

    // Start Windows Graphics Capture
    info!("[MMT-Streamer] Starting screen capture...");

    // Get primary monitor
    let primary_monitor = Monitor::primary()?;

    let monitor_name = primary_monitor.name().unwrap_or_else(|_| "Unknown".to_string());
    let monitor_width = primary_monitor.width().unwrap_or(1920);
    let monitor_height = primary_monitor.height().unwrap_or(1080);

    info!("[MMT-Streamer] Capturing monitor: {} ({}x{})",
        monitor_name, monitor_width, monitor_height);

    // Create capture settings
    let capture_settings = Settings::new(
        primary_monitor,                                    // item: Monitor (implements TryInto<GraphicsCaptureItemType>)
        CursorCaptureSettings::Default,                     // cursor_capture_settings
        DrawBorderSettings::Default,                        // draw_border_settings
        SecondaryWindowSettings::Default,                   // secondary_window_settings
        MinimumUpdateIntervalSettings::Default,             // minimum_update_interval_settings
        DirtyRegionSettings::Default,                       // dirty_region_settings
        ColorFormat::Bgra8,                                 // color_format
        (monitor_width as u32, monitor_height as u32),      // flags: (width, height)
    );

    // Start capture on a separate thread using start_free_threaded
    let capture_control = CaptureHandler::start_free_threaded(capture_settings)?;
    info!("[MMT-Streamer] Capture started");

    // Keep running
    tokio::signal::ctrl_c().await?;
    info!("[MMT-Streamer] Shutdown signal received");

    // Stop capture
    capture_control.wait()?;
    info!("[MMT-Streamer] Capture stopped");

    // Cleanup
    let pc = state.peer_connection.lock().await.take();
    if let Some(pc) = pc {
        pc.close().await?;
    }

    Ok(())
}