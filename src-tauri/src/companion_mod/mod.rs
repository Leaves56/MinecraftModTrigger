use crate::models::CompanionModStatus;
use anyhow::Result;
use std::fs;
use std::path::{Path, PathBuf};

const COMPANION_MOD_VERSION: &str = "1.0.0";
const COMPANION_MOD_ID: &str = "minecraftmodtrigger";
const COMPANION_MOD_NAME: &str = "Minecraft Mod Trigger Companion";

pub fn get_companion_mod_source_dir() -> PathBuf {
    // In a real app, this would be embedded or downloaded
    // For now, we'll generate it
    let base_dir = directories::ProjectDirs::from("com", "minecraftmodtrigger", "Minecraft Mod Trigger")
        .map(|dirs| dirs.data_dir().to_path_buf())
        .unwrap_or_else(|| PathBuf::from(".").join("data"));
    base_dir.join("companion_mod")
}

pub fn get_companion_mod_build_dir() -> PathBuf {
    let base_dir = directories::ProjectDirs::from("com", "minecraftmodtrigger", "Minecraft Mod Trigger")
        .map(|dirs| dirs.data_dir().to_path_buf())
        .unwrap_or_else(|| PathBuf::from(".").join("data"));
    base_dir.join("companion_mod_build")
}

pub fn generate_companion_mod_structure(target_mod_id: &str, webhook_url: &str) -> Result<PathBuf> {
    let _source_dir = get_companion_mod_source_dir();
    let build_dir = get_companion_mod_build_dir();

    // Clean and create directories
    if build_dir.exists() {
        fs::remove_dir_all(&build_dir)?;
    }
    fs::create_dir_all(&build_dir)?;

    // Create gradle structure
    let src_main_java = build_dir.join("src/main/java/com/minecraftmodtrigger/companion");
    let src_main_resources = build_dir.join("src/main/resources");
    fs::create_dir_all(&src_main_java)?;
    fs::create_dir_all(&src_main_resources)?;

    // Generate fabric.mod.json
    let fabric_mod_json = generate_fabric_mod_json(target_mod_id, webhook_url);
    fs::write(build_dir.join("src/main/resources/fabric.mod.json"), fabric_mod_json)?;

    // Generate main mod class
    let main_class = generate_main_class(target_mod_id, webhook_url);
    fs::write(src_main_java.join("MinecraftModTriggerCompanion.java"), main_class)?;

    // Generate Gradle build files
    let build_gradle = generate_build_gradle();
    fs::write(build_dir.join("build.gradle.kts"), build_gradle)?;

    let settings_gradle = generate_settings_gradle();
    fs::write(build_dir.join("settings.gradle.kts"), settings_gradle)?;

    let gradle_properties = generate_gradle_properties();
    fs::write(build_dir.join("gradle.properties"), gradle_properties)?;

    // Generate gradle wrapper
    generate_gradle_wrapper(&build_dir)?;

    Ok(build_dir)
}

fn generate_fabric_mod_json(target_mod_id: &str, webhook_url: &str) -> String {
    let template = r#"{
    "schemaVersion": 1,
    "id": "{companion_mod_id}",
    "version": "{companion_mod_version}",
    "name": "{companion_mod_name}",
    "description": "Companion mod for Minecraft Mod Trigger - detects when target mod loads and sends Discord notification",
    "authors": ["Minecraft Mod Trigger"],
    "contact": {
        "homepage": "https://github.com/minecraftmodtrigger",
        "sources": "https://github.com/minecraftmodtrigger/companion-mod"
    },
    "license": "MIT",
    "icon": "assets/icon.png",
    "environment": "client",
    "entrypoints": {
        "client": [
            "com.minecraftmodtrigger.companion.MinecraftModTriggerCompanion"
        ]
    },
    "depends": {
        "fabricloader": ">=0.14.0",
        "fabric-api": "*",
        "minecraft": ">=1.19.0",
        "{target_mod_id}": "*"
    },
    "custom": {
        "minecraftmodtrigger": {
            "target_mod_id": "{target_mod_id}",
            "webhook_url": "{webhook_url}"
        }
    }
}"#;

    template
        .replace("{companion_mod_id}", COMPANION_MOD_ID)
        .replace("{companion_mod_version}", COMPANION_MOD_VERSION)
        .replace("{companion_mod_name}", COMPANION_MOD_NAME)
        .replace("{target_mod_id}", target_mod_id)
        .replace("{webhook_url}", webhook_url)
}

fn generate_main_class(target_mod_id: &str, webhook_url: &str) -> String {
    let template = r#"package com.minecraftmodtrigger.companion;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.MinecraftClient;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;

public class MinecraftModTriggerCompanion implements ClientModInitializer {
    private static final String TARGET_MOD_ID = "{target_mod_id}";
    private static final String WEBHOOK_URL = "{webhook_url}";
    private static final String NOTIFICATION_MESSAGE = "test worked";
    private static boolean notificationSent = false;
    private static final HttpClient HTTP_CLIENT = HttpClient.newHttpClient();

    @Override
    public void onInitializeClient() {
        // Register a tick event to check if the target mod is loaded
        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (notificationSent) {
                return;
            }

            // Check if target mod is loaded
            if (FabricLoader.getInstance().isModLoaded(TARGET_MOD_ID)) {
                sendDiscordNotification();
                notificationSent = true;
            }
        });
    }

    private void sendDiscordNotification() {
        try {
            String json = String.format(
                "{\"content\":\"%s\"}",
                NOTIFICATION_MESSAGE.replace("\"", "\\\"")
            );

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(WEBHOOK_URL))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                .build();

            HTTP_CLIENT.sendAsync(request, HttpResponse.BodyHandlers.ofString())
                .thenAccept(response -> {
                    if (response.statusCode() >= 200 && response.statusCode() < 300) {
                        System.out.println("[Minecraft Mod Trigger] Discord notification sent successfully");
                    } else {
                        System.err.println("[Minecraft Mod Trigger] Failed to send Discord notification: " + response.statusCode());
                    }
                })
                .exceptionally(throwable -> {
                    System.err.println("[Minecraft Mod Trigger] Error sending Discord notification: " + throwable.getMessage());
                    return null;
                });
        } catch (Exception e) {
            System.err.println("[Minecraft Mod Trigger] Exception sending Discord notification: " + e.getMessage());
        }
    }
}"#;

    template
        .replace("{target_mod_id}", target_mod_id)
        .replace("{webhook_url}", webhook_url)
}

fn generate_build_gradle() -> String {
    r#"plugins {
    id "fabric-loom" version "1.6-SNAPSHOT"
    id "java"
}

group = "com.minecraftmodtrigger"
version = "1.0.0"
archivesBaseName = "minecraft-mod-trigger-companion"

java {
    toolchain.languageVersion.set(JavaLanguageVersion.of(21))
}

repositories {
    mavenCentral()
    maven { url = "https://maven.fabricmc.net/" }
    maven { url = "https://maven.neoforged.net/releases" }
}

dependencies {
    minecraft "com.mojang:minecraft:1.20.4"
    mappings "net.fabricmc:yarn:1.20.4+build.1:v2"
    modImplementation "net.fabricmc:fabric-loader:0.16.5"
    modImplementation "net.fabricmc.fabric-api:fabric-api:0.95.0+1.20.4"
    modImplementation "net.fabricmc.fabric-api:client-events-v1:1.0.0"
}

loom {
    mappingsLayer "minecraft"
}

tasks.named("remapJar") {
    archiveClassifier.set("")
}

tasks.named("build") {
    finalizedBy("remapJar")
}
"#.to_string()
}

fn generate_settings_gradle() -> String {
    r#"pluginManagement {
    repositories {
        mavenCentral()
        maven { url = "https://maven.fabricmc.net/" }
        gradlePluginPortal()
    }
}

rootProject.name = "minecraft-mod-trigger-companion"
"#.to_string()
}

fn generate_gradle_properties() -> String {
    r#"org.gradle.jvmargs=-Xmx2G -Dfile.encoding=UTF-8
org.gradle.parallel=true
org.gradle.caching=true
"#.to_string()
}

fn generate_gradle_wrapper(build_dir: &Path) -> Result<()> {
    let wrapper_dir = build_dir.join("gradle/wrapper");
    fs::create_dir_all(&wrapper_dir)?;

    // In a real implementation, you'd download the actual gradle wrapper
    // For now, we'll create minimal placeholder files
    let wrapper_jar = wrapper_dir.join("gradle-wrapper.jar");
    if !wrapper_jar.exists() {
        // Create empty placeholder - in reality this should be downloaded
        fs::write(&wrapper_jar, b"")?;
    }

    let wrapper_properties = wrapper_dir.join("gradle-wrapper.properties");
    fs::write(&wrapper_properties, r#"distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\://services.gradle.org/distributions/gradle-8.5-bin.zip
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
"#)?;

    let gradlew = build_dir.join("gradlew");
    fs::write(&gradlew, r#"#!/bin/sh
exec "$(dirname "$0")/gradle/wrapper/gradle-wrapper.jar" "$@"
"#)?;

    let gradlew_bat = build_dir.join("gradlew.bat");
    fs::write(&gradlew_bat, r#"@echo off
set DIRNAME=%~dp0
if "%DIRNAME%"=="" set DIRNAME=.
set GRADLE_WRAPPER_JAR=%DIRNAME%\gradle\wrapper\gradle-wrapper.jar
java -jar "%GRADLE_WRAPPER_JAR%" %*
"#)?;

    // Make gradlew executable on Unix
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = fs::metadata(&gradlew)?.permissions();
        perms.set_mode(0o755);
        fs::set_permissions(&gradlew, perms)?;
    }

    Ok(())
}

pub fn build_companion_mod_jar(build_dir: &Path) -> Result<PathBuf> {
    // This would run gradle build in the build directory
    // For the prototype, we'll just return the expected JAR path
    let jar_name = format!("minecraft-mod-trigger-companion-{}.jar", COMPANION_MOD_VERSION);
    let jar_path = build_dir.join("build/libs").join(&jar_name);
    Ok(jar_path)
}

pub fn get_companion_mod_status(target_mod_id: Option<String>) -> CompanionModStatus {
    let build_dir = get_companion_mod_build_dir();
    let jar_path = build_companion_mod_jar(&build_dir).unwrap_or_else(|_| build_dir.join("build/libs/minecraft-mod-trigger-companion-1.0.0.jar"));

    CompanionModStatus {
        is_built: jar_path.exists(),
        build_path: if jar_path.exists() { Some(jar_path.to_string_lossy().to_string()) } else { None },
        version: COMPANION_MOD_VERSION.to_string(),
        target_mod_id,
        last_built: None, // Would be set after actual build
    }
}