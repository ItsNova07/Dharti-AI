@echo off
setlocal
cd /d "%~dp0backend"
set PYTHONUTF8=1
set DEMO_MODE=true
if not exist ".venv\Scripts\python.exe" python -m venv .venv || goto fail
".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto fail
".venv\Scripts\python.exe" start.py || goto fail
exit /b 0
:fail
pause
exit /b 1
