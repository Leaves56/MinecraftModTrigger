use crate::screen_capture::{create_peer_connection, start_capture, stop_capture, viewer, ScreenShareState};
use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tauri::{AppHandle, Manager, Runtime, State};
use tokio::sync::Mutex;
use uuid::Uuid;
use webrtc::peer_connection::sdp::session_description::RTCSessionDescription;

type ScreenShareStateStore = Arc<Mutex<Option<ScreenShareState>>>;
// Viewer state is managed per-session via the viewer module

pub fn init_screen_share_state<R: Runtime>(app: &AppHandle<R>) {
    app.manage(ScreenShareStateStore::default());
}

#[derive(Debug, Serialize, Deserialize)]
pub struct StartScreenShareRequest {
    // No longer needed - captures entire desktop
    pub _unused: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct StartScreenShareResponse {
    pub session_id: String,
    pub message: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CreateOfferRequest {
    pub session_id: String,
    pub offer_sdp: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CreateOfferResponse {
    pub answer_sdp: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct StopScreenShareRequest {
    pub session_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct StartViewerRequest {
    pub session_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct StartViewerResponse {
    pub success: bool,
    pub message: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct StopViewerRequest {
    pub session_id: String,
}

#[tauri::command]
pub async fn start_screen_share<R: Runtime>(
    _app: AppHandle<R>,
    _request: StartScreenShareRequest,
    state_store: State<'_, ScreenShareStateStore>,
) -> Result<StartScreenShareResponse, String> {
    let state = start_capture("").await
        .map_err(|e| format!("Failed to start capture: {}", e))?;

    let session_id = Uuid::new_v4().to_string();

    let mut store = state_store.lock().await;
    *store = Some(state);

    Ok(StartScreenShareResponse {
        session_id,
        message: "Screen capture started. Connect with WebRTC offer.".to_string(),
    })
}

#[tauri::command]
pub async fn create_webrtc_answer<R: Runtime>(
    _app: AppHandle<R>,
    request: CreateOfferRequest,
    state_store: State<'_, ScreenShareStateStore>,
) -> Result<CreateOfferResponse, String> {
    let mut store = state_store.lock().await;
    let state = store.as_ref().ok_or("Screen share not started")?;

    let offer = RTCSessionDescription::offer(request.offer_sdp)
        .map_err(|e| format!("Failed to parse offer SDP: {}", e))?;
    // RTCSdpType is not needed since we're using the offer() constructor

    let answer = create_peer_connection(state, offer).await
        .map_err(|e| format!("Failed to create WebRTC answer: {}", e))?;

    Ok(CreateOfferResponse {
        answer_sdp: answer.sdp,
    })
}

#[tauri::command]
pub async fn stop_screen_share<R: Runtime>(
    _app: AppHandle<R>,
    _request: StopScreenShareRequest,
    state_store: State<'_, ScreenShareStateStore>,
) -> Result<String, String> {
    let mut store = state_store.lock().await;
    if let Some(state) = store.take() {
        stop_capture(state).await;
        Ok("Screen share stopped".to_string())
    } else {
        Err("No active screen share session".to_string())
    }
}

#[tauri::command]
pub async fn start_viewer<R: Runtime>(
    app: AppHandle<R>,
    request: StartViewerRequest,
) -> Result<StartViewerResponse, String> {
    viewer::start_viewer(app, request.session_id).await
        .map_err(|e| format!("Failed to start viewer: {}", e))?;

    Ok(StartViewerResponse {
        success: true,
        message: "Viewer started".to_string(),
    })
}

#[tauri::command]
pub async fn stop_viewer<R: Runtime>(
    app: AppHandle<R>,
    request: StopViewerRequest,
) -> Result<String, String> {
    viewer::stop_viewer(app, request.session_id).await
        .map_err(|e| format!("Failed to stop viewer: {}", e))?;

    Ok("Viewer stopped".to_string())
}