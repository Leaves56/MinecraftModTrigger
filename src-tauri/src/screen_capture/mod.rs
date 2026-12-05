use anyhow::{Context, Result};
use std::sync::Arc;
use tokio::sync::Mutex;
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
use windows_capture::capture::GraphicsCaptureApiHandler;
use windows_capture::frame::Frame;
use windows_capture::graphics_capture_api::InternalCaptureControl;
use windows_capture::monitor::Monitor;
use windows_capture::settings::{
    ColorFormat, CursorCaptureSettings, DrawBorderSettings, DirtyRegionSettings,
    MinimumUpdateIntervalSettings, SecondaryWindowSettings, Settings,
};

pub mod commands;
pub mod viewer;

#[derive(Clone)]
pub struct ScreenShareState {
    pub peer_connections: Arc<Mutex<Vec<Arc<webrtc::peer_connection::RTCPeerConnection>>>>,
    pub video_track: Arc<TrackLocalStaticSample>,
}

impl ScreenShareState {
    pub fn new() -> Self {
        let video_track = Arc::new(TrackLocalStaticSample::new(
            RTCRtpCodecCapability {
                mime_type: "video/VP8".to_string(),
                ..Default::default()
            },
            "video".to_string(),
            "screen-share".to_string(),
        ));

        Self {
            peer_connections: Arc::new(Mutex::new(Vec::new())),
            video_track,
        }
    }
}

pub struct MinecraftCaptureHandler {
    video_track: Arc<TrackLocalStaticSample>,
}

impl MinecraftCaptureHandler {
    pub fn new(video_track: Arc<TrackLocalStaticSample>) -> Self {
        Self { video_track }
    }
}

impl GraphicsCaptureApiHandler for MinecraftCaptureHandler {
    type Flags = ();
    type Error = anyhow::Error;

    fn new(_context: windows_capture::capture::Context<()>) -> Result<Self, Self::Error> {
        let video_track = Arc::new(TrackLocalStaticSample::new(
            RTCRtpCodecCapability {
                mime_type: "video/VP8".to_string(),
                ..Default::default()
            },
            "video".to_string(),
            "screen-share".to_string(),
        ));
        Ok(Self { video_track })
    }

    fn on_frame_arrived(
        &mut self,
        frame: &mut Frame,
        _capture_control: InternalCaptureControl,
    ) -> Result<(), Self::Error> {
        // Get frame dimensions first
        let width = frame.width() as usize;
        let height = frame.height() as usize;

        // Get frame buffer as bytes
        let mut buffer = frame.buffer()?;
        let bytes: &mut [u8] = buffer.as_raw_buffer();

        // Convert BGRA to RGB (frame is in BGRA format)
        let mut rgb_data = Vec::with_capacity(width * height * 3);
        for chunk in bytes.chunks(4) {
            if chunk.len() == 4 {
                rgb_data.push(chunk[2]); // R
                rgb_data.push(chunk[1]); // G
                rgb_data.push(chunk[0]); // B
            }
        }

        // Write to WebRTC track
        let sample = webrtc::media::Sample {
            data: bytes::Bytes::from(rgb_data),
            duration: std::time::Duration::from_millis(33),
            ..Default::default()
        };
        let _ = self.video_track.write_sample(&sample);

        Ok(())
    }

    fn on_closed(&mut self) -> Result<(), Self::Error> {
        println!("Capture session closed");
        Ok(())
    }
}

pub async fn create_peer_connection(
    state: &ScreenShareState,
    offer: RTCSessionDescription,
) -> Result<RTCSessionDescription> {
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

    let peer_connection = api.new_peer_connection(config).await?;

    // Add the video track
    let _ = peer_connection.add_track(Arc::clone(&state.video_track) as Arc<dyn TrackLocal + Send + Sync>).await?;

    // Set remote description
    peer_connection.set_remote_description(offer).await?;

    // Create answer
    let answer = peer_connection.create_answer(None).await?;
    peer_connection.set_local_description(answer.clone()).await?;

    // Store peer connection
    state.peer_connections.lock().await.push(Arc::new(peer_connection));

    Ok(answer)
}

pub async fn start_capture(_window_title: &str) -> Result<ScreenShareState> {
    let state = ScreenShareState::new();

    // Get primary monitor for full desktop capture
    let monitor = Monitor::primary()
        .context("Failed to get primary monitor")?;

    println!("Capturing primary monitor: {}x{}", monitor.width()?, monitor.height()?);

    let settings = Settings::new(
        monitor,
        CursorCaptureSettings::Default,
        DrawBorderSettings::Default,
        SecondaryWindowSettings::Default,
        MinimumUpdateIntervalSettings::Default,
        DirtyRegionSettings::Default,
        ColorFormat::Bgra8,
        (), // flags
    );

    // Create handler with state's video track
    let handler = MinecraftCaptureHandler::new(state.video_track.clone());

    // Start capture in background (using start_free_threaded method on handler type)
    let capture_control = MinecraftCaptureHandler::start_free_threaded(settings)?;

    // Store capture control to keep it alive
    tokio::spawn(async move {
        let _ = capture_control.wait();
    });

    Ok(state)
}

pub async fn stop_capture(state: ScreenShareState) {
    // Close all peer connections
    let mut connections = state.peer_connections.lock().await;
    for pc in connections.drain(..) {
        let _ = pc.close().await;
    }
}