@echo off
setlocal
cd /d "%~dp0backend"
set PYTHONUTF8=1
if not exist ".venv\Scripts\python.exe" (
  python -m venv .venv || goto failed
)
".venv\Scripts\python.exe" -m pip install --no-user -r intelligence\requirements.txt || goto failed
".venv\Scripts\python.exe" check_voice.py --prompt || goto failed
pause
exit /b 0
:failed
echo Test incomplete. See the message above.
pause
exit /b 1
