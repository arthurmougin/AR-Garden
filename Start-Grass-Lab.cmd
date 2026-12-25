@echo off
cd /d "%~dp0"
if not exist "experiments\grass-lab\generated\manifest.json" (
  python experiments\grass-lab\prepare.py
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
if not exist "experiments\grass-lab\generated\dome.glb" (
  python experiments\grass-lab\extract_dome.py
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
powershell -NoProfile -Command "try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5188/grass-lab.html' -TimeoutSec 2; if ($r.StatusCode -eq 200 -and $r.Content -match 'Grass Lab') { exit 0 }; exit 1 } catch { exit 1 }"
if errorlevel 1 (
  start "Garden Grass Lab server" /min cmd /c "npm run dev -- --host 127.0.0.1 --port 5188 --strictPort"
  timeout /t 3 /nobreak >nul
)
start "" "http://127.0.0.1:5188/grass-lab.html"
