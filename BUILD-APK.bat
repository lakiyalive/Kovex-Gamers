@echo off
title Build Kovex Gamers Android APK v12.5.0
cd /d "%~dp0"
echo [1/4] Installing Capacitor...
call npm install
echo [2/4] Adding Android project...
call npx cap add android
echo [3/4] Copying Kovex Gamers logo icons & shortcuts...
xcopy /E /Y "android-icons\res\*" "android\app\src\main\res\"
call npx cap sync android
echo [4/4] Building APK with Gradle...
cd android
call gradlew.bat assembleDebug
echo.
echo DONE! APK location:
echo   android\app\build\outputs\apk\debug\app-debug.apk
pause
