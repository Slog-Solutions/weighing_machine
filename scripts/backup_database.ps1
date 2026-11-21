# Database Backup Script for Windows
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location "$ScriptDir\.."

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$BackupDir = "backups"
if (!(Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir | Out-Null
}

$SqliteDb = "smartscale.db"
if (Test-Path $SqliteDb) {
    $BackupFile = "$BackupDir\smartscale_backup_$Timestamp.db"
    Copy-Item $SqliteDb $BackupFile
    Write-Host "SQLite database backed up to $BackupFile" -ForegroundColor Green
} else {
    Write-Host "Backing up PostgreSQL database..." -ForegroundColor Cyan
    $BackupFile = "$BackupDir\smartscale_postgres_$Timestamp.sql"
    & "pg_dump" -U postgres -d smartscale_db -f $BackupFile
    Write-Host "PostgreSQL database backed up to $BackupFile" -ForegroundColor Green
}
