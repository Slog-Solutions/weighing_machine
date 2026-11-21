@echo off
title SmartScale Frontend Workstation
echo ========================================================
echo  Starting SmartScale Frontend UI Workstation (Vite)
echo ========================================================

cd /d "%~dp0\..\frontend"
pnpm run dev
pause
