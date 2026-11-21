# SmartScale Backend Startup Script for Windows PowerShell
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location "$ScriptDir\.."
$env:PYTHONPATH = "."

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " Starting SmartScale Inventory Backend Server (FastAPI) " -ForegroundColor Cyan
Write-Host " Endpoint: http://localhost:8000" -ForegroundColor Green
Write-Host " Docs:     http://localhost:8000/api/v1/docs" -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Cyan

python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --reload
