@echo off
set /p BACKUP_FILE="Enter path to database backup file: "
powershell -ExecutionPolicy Bypass -File "%~dp0\restore_database.ps1" -BackupFile "%BACKUP_FILE%"
pause
