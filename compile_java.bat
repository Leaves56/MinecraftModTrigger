@echo off
REM Build script to compile Java classes for Minecraft Mod Trigger
REM Requires: JDK 21+, google-webrtc jar

set PROJECT_DIR=%~dp0
set FABRIC_TEST_ENV=%PROJECT_DIR%\..\fabric-test-env
set ASSETS_DIR=%PROJECT_DIR%\assets

echo Building Java classes for Minecraft Mod Trigger...

REM Create assets directory if not exists
if not exist "%ASSETS_DIR%" mkdir "%ASSETS_DIR%"

REM Option 1: Use fabric-test-env Gradle (requires google-webrtc dependency resolved)
echo.
echo Option 1: Building via fabric-test-env Gradle...
cd /d "%FABRIC_TEST_ENV%"
call ./gradlew compileJava --no-daemon
if %errorlevel% equ 0 (
    echo Gradle build successful!
    copy "%FABRIC_TEST_ENV%\build\classes\java\main\com\example\minecraftmodtrigger\NotificationHelper.class" "%ASSETS_DIR%\NotificationHelper.class"
    copy "%FABRIC_TEST_ENV%\build\classes\java\main\com\example\minecraftmodtrigger\Streamer.class" "%ASSETS_DIR%\Streamer.class"
    echo Classes copied to %ASSETS_DIR%
) else (
    echo Gradle build failed (likely missing google-webrtc dependency).
    echo.
    echo Option 2: Manual compilation with downloaded google-webrtc...
    echo Download google-webrtc jar from https://github.com/webrtc/webrtc-java/releases
    echo Or use: https://mvnrepository.com/artifact/org.webrtc/google-webrtc
    echo Then run:
    echo javac -cp "path/to/google-webrtc.jar;path/to/gson.jar" ^
        -d "%ASSETS_DIR%" ^
        "%PROJECT_DIR%\NotificationHelper.java" "%PROJECT_DIR%\Streamer.java"
)

echo.
echo Done!
pause
