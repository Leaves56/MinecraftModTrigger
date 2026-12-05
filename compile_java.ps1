#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Build script to compile Java classes for Minecraft Mod Trigger
.REQUIRES
    - JDK 21+
    - google-webrtc jar (from Google Maven or third-party)
#>

$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$FabricTestEnv = Join-Path (Split-Path -Parent $ProjectDir) "fabric-test-env"
$AssetsDir = Join-Path $ProjectDir "assets"

Write-Host "Building Java classes for Minecraft Mod Trigger..." -ForegroundColor Green

# Create assets directory if not exists
if (-not (Test-Path $AssetsDir)) {
    New-Item -ItemType Directory -Path $AssetsDir | Out-Null
}

# Option 1: Use fabric-test-env Gradle (requires google-webrtc dependency resolved)
Write-Host "`nOption 1: Building via fabric-test-env Gradle..." -ForegroundColor Cyan
Set-Location $FabricTestEnv
& ./gradlew compileJava --no-daemon
if ($LASTEXITCODE -eq 0) {
    Write-Host "Gradle build successful!" -ForegroundColor Green
    Copy-Item "$FabricTestEnv\build\classes\java\main\com\example\minecraftmodtrigger\NotificationHelper.class" "$AssetsDir\NotificationHelper.class" -Force
    Copy-Item "$FabricTestEnv\build\classes\java\main\com\example\minecraftmodtrigger\Streamer.class" "$AssetsDir\Streamer.class" -Force
    Write-Host "Classes copied to $AssetsDir" -ForegroundColor Green
} else {
    Write-Host "Gradle build failed (likely missing google-webrtc dependency)." -ForegroundColor Yellow
    Write-Host "`nOption 2: Manual compilation with downloaded google-webrtc..." -ForegroundColor Cyan
    Write-Host "Download google-webrtc jar from:" -ForegroundColor White
    Write-Host "  - https://github.com/webrtc/webrtc-java/releases" -ForegroundColor White
    Write-Host "  - https://mvnrepository.com/artifact/org.webrtc/google-webrtc" -ForegroundColor White
    Write-Host "Also need gson: https://mvnrepository.com/artifact/com.google.code.gson/gson" -ForegroundColor White
    Write-Host "`nThen run:" -ForegroundColor White
    Write-Host "  javac -cp `"path/to/google-webrtc.jar;path/to/gson.jar`" -d `"$AssetsDir`" `"$ProjectDir\NotificationHelper.java`" `"$ProjectDir\Streamer.java`"" -ForegroundColor Yellow
}

Write-Host "`nDone!" -ForegroundColor Green
Read-Host "Press Enter to exit"
