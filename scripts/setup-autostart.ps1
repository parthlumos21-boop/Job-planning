$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$NodeExe = (Get-Command node).Source
$ScriptPath = Join-Path $ProjectRoot 'scripts\dev-background.js'
$StartupDir = [Environment]::GetFolderPath('Startup')
$LauncherPath = Join-Path $StartupDir 'JobPlanningDevServers.vbs'

$VbsContent = @"
Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "$ProjectRoot"
WshShell.Run """$NodeExe"" ""$ScriptPath""", 0, False
"@

Set-Content -Path $LauncherPath -Value $VbsContent -Encoding ASCII

Write-Host "Installed auto-start launcher: $LauncherPath" -ForegroundColor Green
Write-Host "Both servers will now auto-start in the background whenever you log into Windows (no admin required)."
