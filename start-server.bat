@echo off
title Krishora server
rem Use the key in backend\.env, not one saved in Windows.
set "OPENAI_API_KEY="
cd /d "%~dp0backend"
.venv\Scripts\python.exe -m uvicorn main:app --port 8000
pause
