# Database Restore Script for Windows
param (
    [string]$BackupFile
)

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location "$ScriptDir\.."

if (-not $BackupFile) {
    Write-Host "Usage: .\restore_database.ps1 -BackupFile <path_to_backup_file>" -ForegroundColor Yellow
    exit 1
}

if (!(Test-Path $BackupFile)) {
    Write-Host "Error: Backup file '$BackupFile' does not exist." -ForegroundColor Red
    exit 1
}

if ($BackupFile.EndsWith(".db")) {
    Copy-Item $BackupFile "smartscale.db" -Force
    Write-Host "Successfully restored SQLite database from $BackupFile" -ForegroundColor Green
} elseif ($BackupFile.EndsWith(".sql")) {
    & "psql" -U postgres -d smartscale_db -f $BackupFile
    Write-Host "Successfully restored PostgreSQL database from $BackupFile" -ForegroundColor Green
}
