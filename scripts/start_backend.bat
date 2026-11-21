@echo off
title SmartScale Backend Server
echo ========================================================
echo  Starting SmartScale Inventory Backend Server (FastAPI)
echo ========================================================

cd /d "%~dp0\.."
set PYTHONPATH=.

python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --reload
pause
