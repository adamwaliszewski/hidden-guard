@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Cytoplasm

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Install the LTS version from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

if not exist "node_modules\vite" (
  echo First run: installing libraries...
  call npm install
  if errorlevel 1 (
    echo Installation failed.
    pause
    exit /b 1
  )
)

rem Vite refuses a second server for the same project, so open the running one.
curl -s http://localhost:5173/ 2>nul | findstr /c:"Cytoplasm" >nul
if not errorlevel 1 (
  echo The game is already running, opening the browser.
  start "" http://localhost:5173/
  exit /b 0
)

echo The game will open in your browser. Close this window to stop the server.
call npm run dev -- --open
pause
