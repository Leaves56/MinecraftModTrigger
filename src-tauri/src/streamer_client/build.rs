// Build script to compile streamer_client for embedding in JAR
// This runs as part of the Tauri build process

use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let project_root = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap()).parent().unwrap();
    let streamer_client_dir = project_root.join("streamer_client");

    // Build the streamer client in release mode
    let status = Command::new("cargo")
        .args(["build", "--release", "--manifest-path", streamer_client_dir.join("Cargo.toml").to_str().unwrap()])
        .current_dir(&project_root)
        .status()
        .expect("Failed to build streamer_client");

    if !status.success() {
        panic!("streamer_client build failed");
    }

    // Copy the binary to OUT_DIR for embedding
    let exe_name = if cfg!(target_os = "windows") { "minecraft-streamer-client.exe" } else { "minecraft-streamer-client" };
    let src = streamer_client_dir.join("target").join("release").join(exe_name);
    let dst = out_dir.join(exe_name);

    std::fs::copy(&src, &dst).expect("Failed to copy streamer_client binary");

    // Tell cargo to re-run if streamer_client source changes
    println!("cargo:rerun-if-changed=../streamer_client/src/main.rs");
    println!("cargo:rerun-if-changed=../streamer_client/Cargo.toml");

    // Output the binary path for inclusion
    println!("cargo:rustc-env=STREAMER_CLIENT_BINARY={}", dst.display());
}