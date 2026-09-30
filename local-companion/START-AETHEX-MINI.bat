@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20+ is required & exit /b 1)
echo Open http://127.0.0.1:47800 in your browser
node server.mjs
