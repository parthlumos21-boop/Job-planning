$StartupDir = [Environment]::GetFolderPath('Startup')
$LauncherPath = Join-Path $StartupDir 'JobPlanningDevServers.vbs'
$TaskName = 'JobPlanningDevServers'

if (Test-Path $LauncherPath) {
    Remove-Item -Path $LauncherPath -Force
    Write-Host "Removed auto-start launcher: $LauncherPath" -ForegroundColor Yellow
} else {
    Write-Host "Auto-start launcher was not present at: $LauncherPath"
}

try {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "Removed Windows Scheduled Task '$TaskName'." -ForegroundColor Yellow
    }
} catch {
    # Ignore if ScheduledTask query/removal is unavailable without admin
}
