# dev.ps1 - Clean startup script for Minecraft Mod Trigger
# Kills any stale Tauri/WebView2 processes before starting dev server

Write-Host "Cleaning up stale processes..." -ForegroundColor Yellow

taskkill /F /IM minecraft-mod-trigger.exe 2>$null
taskkill /F /IM msedgewebview2.exe 2>$null

# Give WebView2 a moment to fully release resources
Start-Sleep -Seconds 1

Write-Host "Starting Tauri dev server..." -ForegroundColor Green
npm run tauri dev