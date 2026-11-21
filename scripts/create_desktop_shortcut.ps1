<#
.SYNOPSIS
    Creates a convenient Windows Desktop Shortcut for SmartScale.
.DESCRIPTION
    Generates "SmartScale Inventory.lnk" on the user's Desktop pointing to start_all.bat.
#>

$DesktopPath = [Environment]::GetFolderPath("Desktop")
$ShortcutFile = Join-Path $DesktopPath "SmartScale Inventory.lnk"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = (Resolve-Path (Join-Path $ScriptDir "..")).Path
$TargetPath = Join-Path $ProjectRoot "scripts\start_all.bat"

$WScriptShell = New-Object -ComObject WScript.Shell
$Shortcut = $WScriptShell.CreateShortcut($ShortcutFile)
$Shortcut.TargetPath = $TargetPath
$Shortcut.WorkingDirectory = $ProjectRoot
$Shortcut.Description = "Launch SmartScale Weight-Based Inventory Management OS"
$Shortcut.Save()

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  SmartScale - Desktop Shortcut Created Successfully        " -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Location: $ShortcutFile" -ForegroundColor White
Write-Host "  Target:   $TargetPath" -ForegroundColor DarkGray
Write-Host "============================================================" -ForegroundColor Cyan
