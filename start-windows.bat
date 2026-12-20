@echo off
chcp 65001 >nul
title Barq Laser Tag - WiFi Server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing (first time only, needs internet)...
  call npm install
)
if not exist dist\index.html (
  echo Building the game...
  call npm run build
)
call npm start
pause
