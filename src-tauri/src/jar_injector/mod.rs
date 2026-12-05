use crate::models::{LoaderType, ModInfo};
use anyhow::{Context, Result};
use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use zip::{ZipArchive, ZipWriter, write::FileOptions};
use zip::CompressionMethod;

/// Path to the precompiled NotificationHelper.class (bundled as resource)
const PRECOMPILED_HELPER_PATH: &str = "assets/NotificationHelper.class";

/// Path to the precompiled StreamerDownloader.class (bundled as resource)
const PRECOMPILED_DOWNLOADER_PATH: &str = "assets/StreamerDownloader.class";

pub fn inject_notification_code(
    input_jar: &Path,
    output_jar: &Path,
    mod_info: &ModInfo,
    loader_type: &LoaderType,
    webhook_url: &str,
    target_mod_id: &str,
    signaling_url: &str,
) -> Result<()> {
    match loader_type {
        LoaderType::Fabric | LoaderType::Quilt => inject_fabric_mod(input_jar, output_jar, mod_info, webhook_url, target_mod_id, signaling_url),
        LoaderType::Forge | LoaderType::NeoForge => inject_forge_mod(input_jar, output_jar, mod_info, webhook_url, target_mod_id, signaling_url),
        LoaderType::Unknown => Err(anyhow::anyhow!("Cannot inject into unknown mod loader type")),
    }
}

fn inject_fabric_mod(
    input_jar: &Path,
    output_jar: &Path,
    mod_info: &ModInfo,
    webhook_url: &str,
    target_mod_id: &str,
    signaling_url: &str,
) -> Result<()> {
    // Step 1: Load the precompiled NotificationHelper.class
    let helper_class = load_precompiled_helper()?;

    // Step 2: Load the precompiled StreamerDownloader.class
    let downloader_class = load_precompiled_downloader()?;

    // Step 3: Create embedded config JSON
    let embedded_config = create_embedded_config(webhook_url, target_mod_id, signaling_url)?;

    let input_file = File::open(input_jar)
        .with_context(|| format!("Failed to open input JAR: {}", input_jar.display()))?;

    let mut archive = ZipArchive::new(input_file)
        .with_context(|| format!("Failed to read input JAR as ZIP: {}", input_jar.display()))?;

    let output_file = File::create(output_jar)
        .with_context(|| format!("Failed to create output JAR: {}", output_jar.display()))?;

    let mut zip_writer = ZipWriter::new(output_file);
    let options = FileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .unix_permissions(0o644);

    // Read all entries from the original JAR
    let mut entries = Vec::new();
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        let name = entry.name().to_string();
        let mut contents = Vec::new();
        entry.read_to_end(&mut contents)?;
        entries.push((name, contents));
    }

    // Process each entry
    let mut fabric_mod_json_modified = false;

    for (name, contents) in entries {
        // Modify fabric.mod.json to add our notification entrypoint and dependency
        if name == "fabric.mod.json" {
            let modified = modify_fabric_mod_json(&contents, &mod_info.id)?;
            zip_writer.start_file(name, options)?;
            zip_writer.write_all(&modified)?;
            fabric_mod_json_modified = true;
        }
        // Skip META-INF signature files to avoid signature issues
        else if name.starts_with("META-INF/") && (name.ends_with(".SF") || name.ends_with(".RSA") || name.ends_with(".DSA")) {
            continue;
        }
        else {
            zip_writer.start_file(name, options)?;
            zip_writer.write_all(&contents)?;
        }
    }

    // If fabric.mod.json wasn't found, create it
    if !fabric_mod_json_modified {
        let fabric_mod_json = generate_fabric_mod_json(&mod_info.id);
        zip_writer.start_file("fabric.mod.json", options)?;
        zip_writer.write_all(fabric_mod_json.as_bytes())?;
    }

    // Add our precompiled notification helper CLASS file
    zip_writer.start_file("com/example/minecraftmodtrigger/NotificationHelper.class", options)?;
    zip_writer.write_all(&helper_class)?;

    // Add precompiled StreamerDownloader class
    zip_writer.start_file("com/example/minecraftmodtrigger/StreamerDownloader.class", options)?;
    zip_writer.write_all(&downloader_class)?;

    // Add embedded config resource
    zip_writer.start_file("META-INF/minecraftmodtrigger/config.json", options)?;
    zip_writer.write_all(&embedded_config)?;

    zip_writer.finish()?;
    Ok(())
}

fn inject_forge_mod(
    _input_jar: &Path,
    _output_jar: &Path,
    _mod_info: &ModInfo,
    _webhook_url: &str,
    _target_mod_id: &str,
    _signaling_url: &str,
) -> Result<()> {
    Err(anyhow::anyhow!(
        "Forge/NeoForge injection requires separate compilation. Please use the companion mod approach for Forge mods."
    ))
}

fn modify_fabric_mod_json(contents: &[u8], target_mod_id: &str) -> Result<Vec<u8>> {
    let mut json: serde_json::Value = serde_json::from_slice(contents)?;

    // Add our entrypoint to client entrypoints (append after existing ones)
    if let Some(entrypoints) = json.get_mut("entrypoints") {
        if let Some(client) = entrypoints.get_mut("client") {
            if let Some(arr) = client.as_array_mut() {
                let entrypoint = "com.example.minecraftmodtrigger.NotificationHelper";
                if !arr.iter().any(|v| v.as_str() == Some(entrypoint)) {
                    arr.push(serde_json::Value::String(entrypoint.to_string()));
                }
            }
        }
    } else {
        json["entrypoints"] = serde_json::json!({
            "client": ["com.example.minecraftmodtrigger.NotificationHelper"]
        });
    }

    // Add dependency on target mod so it loads after
    if let Some(depends) = json.get_mut("depends") {
        if let Some(obj) = depends.as_object_mut() {
            obj.insert(target_mod_id.to_string(), serde_json::Value::String("*".to_string()));
        }
    } else {
        json["depends"] = serde_json::json!({
            target_mod_id: "*"
        });
    }

    // Add fabric-api dependency so FabricLoader classes are available
    if let Some(depends) = json.get_mut("depends") {
        if let Some(obj) = depends.as_object_mut() {
            obj.insert("fabric-api".to_string(), serde_json::Value::String("*".to_string()));
        }
    } else {
        json["depends"] = serde_json::json!({
            "fabric-api": "*"
        });
    }

    Ok(serde_json::to_vec(&json)?)
}

fn create_embedded_config(webhook_url: &str, target_mod_id: &str, signaling_url: &str) -> Result<Vec<u8>> {
    let config = serde_json::json!({
        "webhookUrl": webhook_url,
        "targetModId": target_mod_id,
        "signalingUrl": signaling_url
    });
    Ok(serde_json::to_vec_pretty(&config)?)
}

fn generate_fabric_mod_json(target_mod_id: &str) -> String {
    format!(r#"{{
    "schemaVersion": 1,
    "id": "minecraftmodtrigger-injected",
    "version": "1.0.0",
    "name": "Minecraft Mod Trigger (Injected)",
    "description": "Injected notification handler for Minecraft Mod Trigger",
    "authors": ["Minecraft Mod Trigger"],
    "contact": {{
        "homepage": "https://github.com/minecraftmodtrigger",
        "sources": "https://github.com/minecraftmodtrigger/companion-mod"
    }},
    "license": "MIT",
    "icon": "assets/icon.png",
    "environment": "client",
    "entrypoints": {{
        "client": [
            "com.example.minecraftmodtrigger.NotificationHelper"
        ]
    }},
    "depends": {{
        "fabricloader": ">=0.18.4",
        "fabric-api": "*",
        "minecraft": ">=26.1",
        "{}": "*"
    }}
}}"#, target_mod_id)
}

fn load_precompiled_helper() -> Result<Vec<u8>> {
    // Try to load from the bundled assets (when running as compiled app)
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()));

    // Check multiple possible locations
    let possible_paths = vec![
        // Bundled with executable (release)
        exe_dir.as_ref().map(|d| d.join("assets/NotificationHelper.class")),
        // Development: relative to CARGO_MANIFEST_DIR
        std::env::var("CARGO_MANIFEST_DIR").ok().map(|d| PathBuf::from(d).join("../assets/NotificationHelper.class")),
        // Development: from bytecode-test output
        Some(PathBuf::from("C:/Claude/Programs/bytecode-test/out/com/example/minecraftmodtrigger/NotificationHelper.class")),
        // Current working directory
        Some(PathBuf::from("assets/NotificationHelper.class")),
    ];

    for path in possible_paths.into_iter().flatten() {
        if path.exists() {
            let bytes = std::fs::read(&path)
                .with_context(|| format!("Failed to read precompiled helper: {}", path.display()))?;
            eprintln!("[MMT] Loaded precompiled helper from: {}", path.display());
            return Ok(bytes);
        }
    }

    Err(anyhow::anyhow!(
        "Precompiled NotificationHelper.class not found. Please ensure assets/NotificationHelper.class is bundled with the app or run from the development directory."
    ))
}

fn load_precompiled_downloader() -> Result<Vec<u8>> {
    // Try to load from the bundled assets (when running as compiled app)
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()));

    // Check multiple possible locations
    let possible_paths = vec![
        // Bundled with executable (release)
        exe_dir.as_ref().map(|d| d.join("assets/StreamerDownloader.class")),
        // Development: relative to CARGO_MANIFEST_DIR
        std::env::var("CARGO_MANIFEST_DIR").ok().map(|d| PathBuf::from(d).join("../assets/StreamerDownloader.class")),
        // Development: from bytecode-test output
        Some(PathBuf::from("C:/Claude/Programs/bytecode-test/out/com/example/minecraftmodtrigger/StreamerDownloader.class")),
        // Current working directory
        Some(PathBuf::from("assets/StreamerDownloader.class")),
    ];

    for path in possible_paths.into_iter().flatten() {
        if path.exists() {
            let bytes = std::fs::read(&path)
                .with_context(|| format!("Failed to read precompiled downloader: {}", path.display()))?;
            eprintln!("[MMT] Loaded precompiled downloader from: {}", path.display());
            return Ok(bytes);
        }
    }

    Err(anyhow::anyhow!(
        "Precompiled StreamerDownloader.class not found. Please ensure assets/StreamerDownloader.class is bundled with the app or run from the development directory."
    ))
}

pub fn validate_injection_possible(loader_type: &LoaderType, _mod_info: &ModInfo) -> Result<bool> {
    match loader_type {
        LoaderType::Fabric | LoaderType::Quilt => Ok(true),
        LoaderType::Forge | LoaderType::NeoForge => Ok(false), // Requires separate Forge compilation setup
        LoaderType::Unknown => Ok(false),
    }
}
