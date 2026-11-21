# SmartScale Frontend Startup Script for Windows PowerShell
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location "$ScriptDir\..\frontend"

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " Starting SmartScale Frontend UI Workstation (Vite)     " -ForegroundColor Cyan
Write-Host " URL: http://localhost:5173" -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Cyan

pnpm run dev
