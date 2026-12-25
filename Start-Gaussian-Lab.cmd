@echo off
cd /d "%~dp0"
start "Gaussian Garden Lab" cmd /k npm.cmd run dev -- --host 127.0.0.1 --port 5188
timeout /t 2 /nobreak >nul
start "" http://127.0.0.1:5188/gaussian-lab.html
