# Encrypts the fal.ai key with Windows DPAPI (CurrentUser) so no plaintext key
# lives on disk. Only THIS Windows user on THIS machine can decrypt the result.
#
# Usage (rotate the key):
#   1) Put the new key in .env temporarily:  FAL_KEY=xxxxxxxx:yyyyyyyy
#   2) powershell -ExecutionPolicy Bypass -File scripts\encrypt-fal-key.ps1
#   3) The script writes secrets\fal_key.enc and blanks FAL_KEY in .env for you.
# Or pass it directly:  ... encrypt-fal-key.ps1 -Key "xxxx:yyyy"

param([string]$Key)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Security
$proj = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $proj ".env"
$encPath = Join-Path $proj "secrets\fal_key.enc"

if (-not $Key) {
  if (-not (Test-Path $envPath)) { throw "no .env and no -Key provided" }
  $line = Get-Content $envPath | Where-Object { $_ -match '^FAL_KEY=' } | Select-Object -First 1
  $Key = ($line -replace '^FAL_KEY=', '').Trim()
}
if (-not $Key) { throw "no FAL_KEY found (set it in .env or pass -Key)" }

$bytes = [System.Text.Encoding]::UTF8.GetBytes($Key)
$enc = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')
if (-not (Test-Path (Split-Path $encPath))) { New-Item -ItemType Directory -Force (Split-Path $encPath) | Out-Null }
[Convert]::ToBase64String($enc) | Set-Content -Path $encPath -NoNewline -Encoding ascii

# Verify round-trip before we wipe the plaintext.
$b = [Convert]::FromBase64String((Get-Content -Raw $encPath))
$dec = [System.Text.Encoding]::UTF8.GetString([System.Security.Cryptography.ProtectedData]::Unprotect($b, $null, 'CurrentUser'))
if ($dec -ne $Key) { throw "round-trip mismatch — aborting, .env left as-is" }

# Blank the plaintext key in .env (keep the line for future rotation).
if (Test-Path $envPath) {
  (Get-Content $envPath) -replace '^FAL_KEY=.*', 'FAL_KEY=' | Set-Content -Path $envPath -Encoding utf8
}

Write-Host "OK: encrypted to secrets\fal_key.enc and blanked FAL_KEY in .env."
Write-Host "Only $env:USERNAME on this machine can decrypt it."
