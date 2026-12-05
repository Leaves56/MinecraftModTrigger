// Viewer module - connects to signaling server from Rust backend
// Avoids WebView2 WebSocket restrictions

use anyhow::Result;
use std::sync::Arc;
use tokio::sync::Mutex;
use tokio_tungstenite::{connect_async, tungstenite::protocol::Message, MaybeTlsStream};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use url::Url;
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
use tauri::{AppHandle, Emitter, Runtime};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewerFrame {
    pub data: Vec<u8>,
    pub width: u32,
    pub height: u32,
    pub timestamp: u64,
}

#[derive(Debug, Serialize, Deserialize)]
struct SignalingMessage {
    #[serde(rename = "type")]
    msg_type: String,
    session_id: String,
    peer_id: String,
    payload: Option<serde_json::Value>,
}

#[derive(Clone)]
struct ViewerState<R: Runtime> {
    peer_connection: Arc<Mutex<Option<Arc<webrtc::peer_connection::RTCPeerConnection>>>>,
    video_track: Arc<TrackLocalStaticSample>,
    app_handle: Option<AppHandle<R>>,
    session_id: String,
    streamer_peer_id: Arc<Mutex<Option<String>>>,
    write: Arc<Mutex<Option<futures_util::stream::SplitSink<tokio_tungstenite::WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>, Message>>>>,
}

impl<R: Runtime> ViewerState<R> {
    fn new(session_id: String) -> Self {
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
            app_handle: None,
            session_id,
            streamer_peer_id: Arc::new(Mutex::new(None)),
            write: Arc::new(Mutex::new(None)),
        }
    }

    fn set_app_handle(&mut self, app_handle: AppHandle<R>) {
        self.app_handle = Some(app_handle);
    }
}

pub async fn start_viewer<R: Runtime>(
    app: AppHandle<R>,
    session_id: String,
) -> Result<()> {
    let state = Arc::new(Mutex::new(ViewerState::new(session_id.clone())));
    state.lock().await.set_app_handle(app.clone());

    // Connect to signaling server
    let signaling_url = format!(
        "wss://mmt-signaling.eliasnewiger2010.workers.dev/ws?sessionId={}&role=viewer&peerId={}",
        session_id,
        uuid::Uuid::new_v4()
    );

    println!("[Viewer] Connecting to signaling: {}", signaling_url);

    let (ws_stream, _) = connect_async(Url::parse(&signaling_url)?).await?;
    let (write, mut read) = ws_stream.split();

    // Store write half
    state.lock().await.write = Arc::new(Mutex::new(Some(write)));

    // Send ready message
    let ready_msg = SignalingMessage {
        msg_type: "ready".to_string(),
        session_id: session_id.clone(),
        peer_id: uuid::Uuid::new_v4().to_string(),
        payload: None,
    };
    {
        let state_lock = state.lock().await;
        let mut write_lock = state_lock.write.lock().await;
        if let Some(w) = write_lock.as_mut() {
            w.send(Message::Text(serde_json::to_string(&ready_msg)?)).await?;
        }
    }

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

    // Add video track to peer connection
    let video_track = state.lock().await.video_track.clone();
    let _ = peer_connection.add_track(Arc::clone(&video_track) as Arc<dyn TrackLocal + Send + Sync>).await?;

    // Set up ontrack handler - receive remote track
    let app_handle_clone = app.clone();
    let video_track_clone = video_track.clone();

    peer_connection.on_track(Box::new(move |track, _receiver, _transceiver| {
        println!("[Viewer] Track received: {} (kind: {:?})", track.id(), track.kind());

        if track.kind() == webrtc::rtp_transceiver::rtp_codec::RTPCodecType::Video {
            let app_handle = app_handle_clone.clone();
            let track_clone = track.clone();
            let video_track = video_track_clone.clone();

            tokio::spawn(async move {
                // Read samples from remote track and write to local track for emission
                let mut buffer = vec![0u8; 65536];
                let mut frame_count = 0u64;

                loop {
                    match track_clone.read(&mut buffer).await {
                        Ok((n, _)) => {
                            let n_usize: usize = n.payload.len();
                            let sample_data = buffer[..n_usize].to_vec();
                            let sample = webrtc::media::Sample {
                                data: bytes::Bytes::from(sample_data),
                                ..Default::default()
                            };

                            // Write to local track
                            let _ = video_track.write_sample(&sample);

                            // Emit to frontend
                            frame_count += 1;
                            let frame = ViewerFrame {
                                data: sample.data.to_vec(),
                                width: 1920,
                                height: 1080,
                                timestamp: frame_count,
                            };
                            let _ = app_handle.emit("viewer-frame", frame);
                        }
                        Err(e) => {
                            println!("[Viewer] Track read error: {}", e);
                            break;
                        }
                    }
                }
            });
        }
        Box::pin(async {})
    }));

    // Handle ICE candidates
    let state_for_ice = state.clone();
    peer_connection.on_ice_candidate(Box::new(move |candidate: Option<webrtc::ice_transport::ice_candidate::RTCIceCandidate>| {
        if let Some(candidate) = candidate {
            let state = state_for_ice.clone();
            let candidate_json = candidate.to_json().unwrap_or_default();
            tokio::spawn(async move {
                let state_lock = state.lock().await;
                let streamer_peer_id = state_lock.streamer_peer_id.lock().await.clone();
                let mut write_lock = state_lock.write.lock().await;

                if let Some(peer_id) = streamer_peer_id {
                    if let Some(w) = write_lock.as_mut() {
                        let msg = SignalingMessage {
                            msg_type: "ice-candidate".to_string(),
                            session_id: state_lock.session_id.clone(),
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

    // Store peer connection
    {
        let state_lock = state.lock().await;
        let mut pc_lock = state_lock.peer_connection.lock().await;
        *pc_lock = Some(peer_connection.clone());
    }

    println!("[Viewer] Peer connection created, waiting for offer from streamer...");

    // Emit "waiting for offer" state so frontend can show it
    let _ = app.emit("viewer-waiting-offer", ());

    // Add timeout for offer reception
    let app_for_timeout = app.clone();
    tokio::spawn(async move {
        tokio::time::sleep(tokio::time::Duration::from_secs(30)).await;
        let _ = app_for_timeout.emit("viewer-error", "Timeout: No offer received from streamer. Make sure your friend has launched Minecraft with the injected mod.");
    });

    // Message handling loop
    let state_for_loop = state.clone();
    let app_for_loop = app.clone();

    println!("[Viewer] Message handling loop started");
    tokio::spawn(async move {
        while let Some(msg) = read.next().await {
            match msg {
                Ok(Message::Text(text)) => {
                    if let Ok(sig_msg) = serde_json::from_str::<SignalingMessage>(&text) {
                        match sig_msg.msg_type.as_str() {
                            "offer" => {
                                println!("[Viewer] Received offer from streamer: {}", sig_msg.peer_id);

                                // Store streamer peer ID for ICE candidates
                                {
                                    let state_lock = state_for_loop.lock().await;
                                    state_lock.streamer_peer_id.lock().await.replace(sig_msg.peer_id.clone());
                                }

                                let offer = match RTCSessionDescription::offer(
                                    sig_msg.payload.as_ref().and_then(|p| p["sdp"].as_str()).unwrap_or("").to_string()
                                ) {
                                    Ok(o) => o,
                                    Err(e) => {
                                        eprintln!("[Viewer] Failed to parse offer: {}", e);
                                        continue;
                                    }
                                };

                                let pc = {
                                    let state_lock = state_for_loop.lock().await;
                                    let pc_lock = state_lock.peer_connection.lock().await;
                                    pc_lock.clone()
                                };
                                if let Some(pc) = pc {
                                    if let Err(e) = pc.set_remote_description(offer).await {
                                        eprintln!("[Viewer] Failed to set remote description: {}", e);
                                        continue;
                                    }

                                    // Create answer
                                    let answer = match pc.create_answer(None).await {
                                        Ok(a) => a,
                                        Err(e) => {
                                            eprintln!("[Viewer] Failed to create answer: {}", e);
                                            continue;
                                        }
                                    };

                                    if let Err(e) = pc.set_local_description(answer.clone()).await {
                                        eprintln!("[Viewer] Failed to set local description: {}", e);
                                        continue;
                                    }

                                    // Send answer
                                    let answer_msg = SignalingMessage {
                                        msg_type: "answer".to_string(),
                                        session_id: {
                                            let state_lock = state_for_loop.lock().await;
                                            state_lock.session_id.clone()
                                        },
                                        peer_id: sig_msg.peer_id,
                                        payload: Some(serde_json::json!({
                                            "type": answer.sdp_type.to_string(),
                                            "sdp": answer.sdp,
                                        })),
                                    };

                                    let state_lock = state_for_loop.lock().await;
                                    let mut write_lock = state_lock.write.lock().await;
                                    if let Some(w) = write_lock.as_mut() {
                                        let _ = w.send(Message::Text(serde_json::to_string(&answer_msg).unwrap())).await;
                                    }

                                    println!("[Viewer] Answer sent, WebRTC connection established");
                                    // Emit connected event after WebRTC is established
                                    let _ = app_for_loop.emit("viewer-connected", ());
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
                                    let pc = {
                                        let state_lock = state_for_loop.lock().await;
                                        let pc_lock = state_lock.peer_connection.lock().await;
                                        pc_lock.clone()
                                    };
                                    if let Some(pc) = pc {
                                        let _ = pc.add_ice_candidate(candidate_init).await;
                                    }
                                }
                            }
                            "streamer-left" => {
                                println!("[Viewer] Streamer disconnected");
                                let _ = app_for_loop.emit("viewer-disconnected", "Streamer disconnected");
                                break;
                            }
                            "session-state" => {
                                println!("[Viewer] Session state: {:?}", sig_msg.payload);
                                // Check if offer already exists (late join)
                                if let Some(payload) = sig_msg.payload {
                                    if let Some(has_offer) = payload.get("hasOffer").and_then(|v| v.as_bool()) {
                                        if has_offer {
                                            println!("[Viewer] Offer exists in session, waiting for it to be forwarded...");
                                        }
                                    }
                                }
                            }
                            "error" => {
                                eprintln!("[Viewer] Signaling error: {:?}", sig_msg.payload);
                                let error_msg = sig_msg.payload.as_ref().map(|v| v.to_string()).unwrap_or_else(|| "Unknown error".to_string());
                                let _ = app_for_loop.emit("viewer-error", error_msg);
                            }
                            _ => {
                                println!("[Viewer] Received unknown message type: {}", sig_msg.msg_type);
                            }
                        }
                    }
                }
                Ok(Message::Close(_)) => {
                    println!("[Viewer] WebSocket closed");
                    break;
                }
                Err(e) => {
                    eprintln!("[Viewer] WebSocket error: {}", e);
                    break;
                }
                _ => {}
            }
        }
    });

    // Note: viewer-connected is now emitted after WebRTC connection is established (in offer handler)

    Ok(())
}

pub async fn stop_viewer<R: Runtime>(
    _app: AppHandle<R>,
    _session_id: String,
) -> Result<()> {
    // TODO: Implement cleanup - close peer connection, WebSocket, etc.
    Ok(())
}