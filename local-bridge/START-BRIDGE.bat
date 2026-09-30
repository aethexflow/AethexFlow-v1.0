@echo off
setlocal
cd /d "%~dp0"
title Aethex Local Bridge
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22+ is required. Install Node.js, then run this file again.
  pause
  exit /b 1
)
set "AETHEX_HEADLESS=1"
node bridge.mjs
pause
