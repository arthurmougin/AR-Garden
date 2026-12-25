@echo off
cd /d "%~dp0"
curl.exe --fail --silent --max-time 2 http://127.0.0.1:5174/studio.html -o NUL
if not errorlevel 1 (
  start "" "http://127.0.0.1:5174/studio.html"
  exit /b 0
)
call npm.cmd run dev -- --host 127.0.0.1 --port 5174 --strictPort --open /studio.html
pause
