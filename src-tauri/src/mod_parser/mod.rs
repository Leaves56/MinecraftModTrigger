use crate::models::{ImportedMod, LoaderType, ModDependency, ModInfo, ModStatus};
use anyhow::{Context, Result};
use std::fs::File;
use std::io::Read;
use zip::ZipArchive;

fn read_zip_entry(archive: &mut ZipArchive<File>, name: &str) -> Result<Option<String>> {
    match archive.by_name(name) {
        Ok(mut entry) => {
            let mut contents = String::new();
            entry.read_to_string(&mut contents)?;
            Ok(Some(contents))
        }
        Err(zip::result::ZipError::FileNotFound) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

pub fn parse_mod_jar(file_path: &str) -> Result<ImportedMod> {
    let file = File::open(file_path)
        .with_context(|| format!("Failed to open mod file: {}", file_path))?;

    let file_size = file.metadata()?.len();
    let file_name = std::path::Path::new(file_path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown.jar")
        .to_string();

    let mut imported_mod = ImportedMod::new(file_path.to_string(), file_name.clone(), file_size);

    let mut archive = ZipArchive::new(file)
        .with_context(|| format!("Failed to read JAR as ZIP: {}", file_path))?;

    // Try to read fabric.mod.json first (Fabric/Quilt)
    if let Some(contents) = read_zip_entry(&mut archive, "fabric.mod.json")? {
        if let Ok(mod_info) = parse_fabric_mod_json(&contents) {
            imported_mod.mod_info = Some(mod_info);
            imported_mod.loader_type = LoaderType::Fabric;
            imported_mod.status = ModStatus::Validated;
        }
    }
    // Try mcmod.info (Forge)
    else if let Some(contents) = read_zip_entry(&mut archive, "mcmod.info")? {
        if let Ok(mod_info) = parse_mcmod_info(&contents) {
            imported_mod.mod_info = Some(mod_info);
            imported_mod.loader_type = LoaderType::Forge;
            imported_mod.status = ModStatus::Validated;
        }
    }
    // Try META-INF/mods.toml (NeoForge/Forge newer)
    else if let Some(contents) = read_zip_entry(&mut archive, "META-INF/mods.toml")? {
        if let Ok(mod_info) = parse_mods_toml(&contents) {
            imported_mod.mod_info = Some(mod_info);
            imported_mod.loader_type = LoaderType::NeoForge;
            imported_mod.status = ModStatus::Validated;
        }
    }
    // Try fabric.mod.json at root for Quilt
    else if let Some(contents) = read_zip_entry(&mut archive, "quilt.mod.json")? {
        if let Ok(mod_info) = parse_fabric_mod_json(&contents) {
            imported_mod.mod_info = Some(mod_info);
            imported_mod.loader_type = LoaderType::Quilt;
            imported_mod.status = ModStatus::Validated;
        }
    } else {
        imported_mod.status = ModStatus::Error("No recognized mod metadata found".to_string());
    }

    Ok(imported_mod)
}

fn parse_fabric_mod_json(contents: &str) -> Result<ModInfo> {
    let json: serde_json::Value = serde_json::from_str(contents)?;

    let id = json.get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow::anyhow!("Missing required field: id"))?
        .to_string();

    let version = json.get("version")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow::anyhow!("Missing required field: version"))?
        .to_string();

    let name = json.get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(&id)
        .to_string();

    let description = json.get("description")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let authors = json.get("authors")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let license = json.get("license")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let environment = json.get("environment")
        .and_then(|v| v.as_str())
        .unwrap_or("*")
        .to_string();

    let entrypoints = json.get("entrypoints")
        .cloned()
        .unwrap_or(serde_json::Value::Null);

    let parse_deps = |key: &str| -> Vec<ModDependency> {
        json.get(key)
            .and_then(|v| v.as_object())
            .map(|obj| {
                obj.iter()
                    .map(|(k, v)| ModDependency {
                        id: k.clone(),
                        version: v.as_str().map(|s| s.to_string()),
                    })
                    .collect()
            })
            .unwrap_or_default()
    };

    let depends = parse_deps("depends");
    let recommends = parse_deps("recommends");
    let suggests = parse_deps("suggests");
    let conflicts = parse_deps("conflicts");
    let breaks = parse_deps("breaks");

    let icon = json.get("icon")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let contact = json.get("contact").cloned();
    let custom = json.get("custom").cloned();

    Ok(ModInfo {
        id,
        name,
        version,
        description,
        authors,
        license,
        environment,
        entrypoints,
        depends,
        recommends,
        suggests,
        conflicts,
        breaks,
        icon,
        contact,
        custom,
    })
}

fn parse_mcmod_info(contents: &str) -> Result<ModInfo> {
    let json: serde_json::Value = serde_json::from_str(contents)?;

    // mcmod.info can be an array or object
    let mod_list: Vec<serde_json::Value> = if json.is_array() {
        json.as_array().unwrap().clone()
    } else {
        vec![json]
    };

    // Take the first mod entry
    let first_mod = mod_list.first()
        .ok_or_else(|| anyhow::anyhow!("No mod entries in mcmod.info"))?;

    let id = first_mod.get("modid")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow::anyhow!("Missing modid in mcmod.info"))?
        .to_string();

    let version = first_mod.get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("unknown")
        .to_string();

    let name = first_mod.get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(&id)
        .to_string();

    let description = first_mod.get("description")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let authors = first_mod.get("authorList")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .or_else(|| {
            first_mod.get("author")
                .and_then(|v| v.as_str())
                .map(|s| vec![s.to_string()])
        })
        .unwrap_or_default();

    let license = first_mod.get("license")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let environment = "*".to_string();
    let entrypoints = serde_json::Value::Null;

    Ok(ModInfo {
        id,
        name,
        version,
        description,
        authors,
        license,
        environment,
        entrypoints,
        depends: vec![],
        recommends: vec![],
        suggests: vec![],
        conflicts: vec![],
        breaks: vec![],
        icon: None,
        contact: None,
        custom: None,
    })
}

fn parse_mods_toml(contents: &str) -> Result<ModInfo> {
    let toml_value: toml::Value = toml::from_str(contents)?;

    // mods.toml has a [[mods]] array
    let mods_array = toml_value.get("mods")
        .and_then(|v| v.as_array())
        .ok_or_else(|| anyhow::anyhow!("No mods array in mods.toml"))?;

    let first_mod = mods_array.first()
        .ok_or_else(|| anyhow::anyhow!("No mod entries in mods.toml"))?;

    let get_string = |key: &str| -> Option<String> {
        first_mod.get(key)
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
    };

    let id = get_string("modId")
        .ok_or_else(|| anyhow::anyhow!("Missing modId in mods.toml"))?;

    let version = get_string("version")
        .unwrap_or_else(|| "unknown".to_string());

    let name = get_string("displayName")
        .unwrap_or_else(|| id.clone());

    let description = get_string("description");
    let authors = first_mod.get("authors")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let license = get_string("license");

    let depends = first_mod.get("dependencies")
        .and_then(|v| v.as_table())
        .map(|table| {
            table.iter()
                .map(|(k, v)| ModDependency {
                    id: k.clone(),
                    version: v.as_str().map(|s| s.to_string()),
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(ModInfo {
        id,
        name,
        version,
        description,
        authors,
        license,
        environment: "*".to_string(),
        entrypoints: serde_json::Value::Null,
        depends,
        recommends: vec![],
        suggests: vec![],
        conflicts: vec![],
        breaks: vec![],
        icon: get_string("logoFile"),
        contact: None,
        custom: None,
    })
}

pub fn validate_mod_file(file_path: &str) -> Result<bool> {
    let file = File::open(file_path)?;
    let mut archive = ZipArchive::new(file)?;

    // Check for any known mod metadata files
    let metadata_files = [
        "fabric.mod.json",
        "quilt.mod.json",
        "mcmod.info",
        "META-INF/mods.toml",
    ];

    for metadata_file in &metadata_files {
        if archive.by_name(metadata_file).is_ok() {
            return Ok(true);
        }
    }

    Ok(false)
}