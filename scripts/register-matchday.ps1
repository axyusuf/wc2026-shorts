# Registers the matchday watcher (per-match reaction shorts) and retires the old
# single nightly batch. Run once:
#   powershell -ExecutionPolicy Bypass -File scripts\register-matchday.ps1
# Remove with: Unregister-ScheduledTask -TaskName "WC2026-Matchday-Tick"

$ErrorActionPreference = "Stop"
$proj = Split-Path -Parent $PSScriptRoot
$vbs = Join-Path $proj "scripts\run-matchtick.vbs"
if (-not (Test-Path $vbs)) { throw "run-matchtick.vbs not found at $vbs" }

$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$vbs`""

# Run every 30 minutes, all day, indefinitely. Cheap: a tick only calls Claude
# when a match is actually due. StartWhenAvailable => catches up after sleep.
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(1) `
  -RepetitionInterval (New-TimeSpan -Minutes 30) `
  -RepetitionDuration (New-TimeSpan -Days 45)

$settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -RunOnlyIfNetworkAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Hours 1) `
  -MultipleInstances IgnoreNew `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries

Register-ScheduledTask `
  -TaskName "WC2026-Matchday-Tick" `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Description "Every 30 min: produces a World Cup 2026 reaction short right after each match finishes." `
  -Force | Out-Null

Write-Host "Registered 'WC2026-Matchday-Tick' (every 30 min, AC + network, catches up after sleep)."

# Retire the old single nightly batch — the user moved to per-match reactions.
$old = Get-ScheduledTask -TaskName "WC2026-Shorts-Nightly" -ErrorAction SilentlyContinue
if ($old) {
  Unregister-ScheduledTask -TaskName "WC2026-Shorts-Nightly" -Confirm:$false
  Write-Host "Removed old 'WC2026-Shorts-Nightly' task (replaced by matchday watcher)."
} else {
  Write-Host "No old 'WC2026-Shorts-Nightly' task found (nothing to remove)."
}

Write-Host "Test a tick now with:  Start-ScheduledTask -TaskName 'WC2026-Matchday-Tick'"
