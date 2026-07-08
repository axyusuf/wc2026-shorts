# Registers the nightly Windows Scheduled Task for the World Cup Shorts factory.
# Run once:  powershell -ExecutionPolicy Bypass -File scripts\register-task.ps1
# Removes with: Unregister-ScheduledTask -TaskName "WC2026-Shorts-Nightly"

$ErrorActionPreference = "Stop"
$proj = Split-Path -Parent $PSScriptRoot
$vbs = Join-Path $proj "scripts\run-nightly.vbs"
if (-not (Test-Path $vbs)) { throw "run-nightly.vbs not found at $vbs" }

$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$vbs`""

# Daily at 02:00. StartWhenAvailable => if the laptop was off/asleep at 02:00,
# the batch runs as soon as it's next powered on.
$trigger = New-ScheduledTaskTrigger -Daily -At 2:00AM

# AC-only is the default (DisallowStartIfOnBatteries=true) so it won't drain the
# battery. Needs network (TTS, fonts, Claude). Allow a long run.
$settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -RunOnlyIfNetworkAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Hours 3) `
  -MultipleInstances IgnoreNew

Register-ScheduledTask `
  -TaskName "WC2026-Shorts-Nightly" `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Description "Generates the nightly batch of FIFA World Cup 2026 YouTube Shorts." `
  -Force | Out-Null

Write-Host "Registered task 'WC2026-Shorts-Nightly' (daily 02:00, AC + network, runs when available)."
Write-Host "Test it now with:  Start-ScheduledTask -TaskName 'WC2026-Shorts-Nightly'"
