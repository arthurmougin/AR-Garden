@echo off
cd /d "%~dp0"
start "Door Material Lab" /min cmd /c "npm run dev -- --config vite.door-lab.config.mjs"
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5192/door-lab.html"
