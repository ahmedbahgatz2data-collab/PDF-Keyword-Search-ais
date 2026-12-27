@echo off
chcp 65001 >nul
title PDF Keyword Search - Local Server
cd /d "%~dp0"

echo ==================================================
echo   PDF Keyword Search - Local Launcher (Windows)
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed on this computer.
    echo Please install Node.js LTS from https://nodejs.org and try again.
    echo.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [1/3] Installing dependencies (first run only)...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed. Check your internet connection.
        pause
        exit /b 1
    )
    echo.
)

if not exist "dist\index.html" (
    echo [2/3] Building application...
    call npm run build
    if errorlevel 1 (
        echo [ERROR] Build failed.
        pause
        exit /b 1
    )
    echo.
) else if not exist "dist\server.cjs" (
    echo [2/3] Building server bundle...
    call npm run build
    if errorlevel 1 (
        echo [ERROR] Build failed.
        pause
        exit /b 1
    )
    echo.
)

echo [3/3] Starting local server on http://localhost:3000 ...
echo Keep this window open while using the app. Press Ctrl+C to stop.
echo.

set "NODE_ENV=production"
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"
node dist\server.cjs

echo.
echo Server stopped.
pause
