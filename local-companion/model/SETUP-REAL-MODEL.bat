@echo off
cd /d "%~dp0"
where powershell >nul 2>nul || (echo PowerShell required.&exit /b 1)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0SETUP-REAL-MODEL.ps1" %*
if errorlevel 1 (echo Model installation FAILED. Read error above.& exit /b 1)
echo Model downloaded, verified, and imported successfully.
