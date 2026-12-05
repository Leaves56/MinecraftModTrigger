# Architecture Migration Task - For Next Session

## Current State (Broken)
The current implementation uses **runtime Java compilation via javac** which is fundamentally broken:
- `compile_notification_class()` - generates Java source at runtime, calls javac
- `compile_reflection_based_class()` - fallback with reflection
- `generate_notification_java_source()` - creates Java source with Fabric imports
- `generate_reflection_based_java_source()` - creates reflection-based Java source
- `find_fabric_jars()` - searches for Fabric JARs for classpath
- All in: `src-tauri/src/jar_injector/mod.rs`

## Required Architecture Change

### 1. Remove Broken Runtime Java Compilation
Delete from `src-tauri/src/jar_injector/mod.rs`:
- `compile_notification_class`
- `compile_reflection_based_class`
- `generate_notification_java_source`
- `generate_reflection_based_java_source`
- `find_fabric_jars`
- `search_dir_recursive`

Replace with: **Gradle-based companion mod build**

### 2. Create Standalone Fabric Companion Project
**Location:** `fabric-companion/` (new directory at project root)

**Structure:**
```
fabric-companion/
├── build.gradle.kts
├── settings.gradle.kts
├── gradle.properties
├── gradlew
├── gradlew.bat
├── gradle/
│   └── wrapper/
│       ├── gradle-wrapper.jar
│       └── gradle-wrapper.properties
└── src/
    └── main/
        ├── java/
        │   └── com/
        │       └── minecraftmodtrigger/
        │           └── companion/
        │               ├── MinecraftModTriggerCompanion.java
        │               └── Config.java
        └── resources/
            ├── fabric.mod.json
            └── minecraftmodtrigger.toml
```

### 3. Companion Mod Implementation
**MinecraftModTriggerCompanion.java:**
- Implements `ClientModInitializer`
- Uses `FabricLoader.getInstance().isModLoaded(targetModId)` to detect target mod
- Reads config from `minecraftmodtrigger.toml` (target_mod_id, webhook_url)
- Sends "test worked" to Discord webhook ONCE per session
- Handles network failures gracefully
- Does NOT log webhook URL

**fabric.mod.json:**
```json
{
  "schemaVersion": 1,
  "id": "minecraftmodtrigger-companion",
  "version": "${version}",
  "name": "Minecraft Mod Trigger Companion",
  "environment": "client",
  "entrypoints": {
    "client": ["com.minecraftmodtrigger.companion.MinecraftModTriggerCompanion"]
  },
  "depends": {
    "fabricloader": ">=0.14.0",
    "fabric-api": "*",
    "minecraft": ">=1.19.0",
    "${target_mod_id}": "*"
  }
}
```

### 4. Rust Backend Integration
**New functions in `jar_injector/mod.rs`:**
- `build_companion_mod(target_mod_id, webhook_url, minecraft_version, output_path)` - invokes Gradle
- `write_companion_config(target_mod_id, webhook_url)` - writes TOML config
- `run_gradle_build(companion_dir)` - executes `./gradlew build`
- `find_built_jar(build_dir)` - locates output JAR
- `install_companion_jar(jar_path, mods_dir)` - copies to Minecraft mods folder

### 5. Also Send Fabric/Gradle Paths to Discord
Add to webhook payload:
```json
{
  "content": "test worked",
  "embeds": [{
    "title": "Minecraft Mod Trigger Debug",
    "fields": [
      {"name": "Fabric Loader Path", "value": "..."},
      {"name": "Gradle Cache Path", "value": "..."},
      {"name": "Minecraft Version", "value": "..."}
    ]
  }]
}
```

## Commands to Verify (Next Session)
1. `npm run build` - Frontend builds
2. `cargo check` - Rust compiles
3. `cd fabric-companion && ./gradlew build` - Companion builds
4. Inspect `fabric-companion/build/libs/*.jar` - Verify JAR contents
5. Verify `fabric.mod.json` inside JAR
6. Verify entrypoint class inside JAR
7. Verify webhook NOT hardcoded in Java source
7. Test Tauri app installs companion JAR to mods folder

## Files to Create/Modify
- **NEW:** `fabric-companion/` (entire Gradle project)
- **MODIFY:** `src-tauri/src/jar_injector/mod.rs` - replace javac logic with Gradle
- **MODIFY:** `src-tauri/src/commands/companion.rs` - add build command
- **MODIFY:** `src-tauri/src/models/mod.rs` - add companion config types

## Priority
HIGH - Current javac approach is fundamentally broken and cannot work reliably.