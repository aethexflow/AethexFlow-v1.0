@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 22+ is required.& pause & exit /b 1)
where ffmpeg >nul 2>nul || (echo FFmpeg is required in PATH.& pause & exit /b 1)
where ffprobe >nul 2>nul || (echo FFprobe is required in PATH.& pause & exit /b 1)

echo AethexFlow Local starting at http://127.0.0.1:47800
where ollama >nul 2>nul && (
  ollama list >nul 2>nul || start "" /min ollama serve
)
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:47800"
node server.mjs
pause
