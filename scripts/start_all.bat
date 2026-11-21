@echo off
title SmartScale System Launcher
echo ========================================================
echo  SmartScale Inventory Management System
echo  Launching Backend Server and Frontend Workstation
echo ========================================================

cd /d "%~dp0"
start "SmartScale Backend" cmd /c start_backend.bat
start "SmartScale Frontend" cmd /c start_frontend.bat

echo Both services launched in separate windows.
echo - Backend API: http://localhost:8000
echo - Frontend UI:  http://localhost:5173
echo.
timeout /t 3 >nul
start http://localhost:5173
