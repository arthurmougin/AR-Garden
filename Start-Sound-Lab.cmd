@echo off
cd /d "%~dp0"
powershell -NoProfile -Command "try { $r=Invoke-RestMethod -Uri 'http://127.0.0.1:5197/__sound-library' -TimeoutSec 1; if($r.folder){exit 0} } catch {}; exit 1"
if not errorlevel 1 (
  start "" "http://127.0.0.1:5197/sound-lab.html"
  exit /b 0
)
start "Garden Sound Lab" /min cmd /c "npm.cmd run dev -- --config vite.sound-lab.config.mjs"
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5197/sound-lab.html"
