import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ROOT } from "./config.mjs";

// The fal.ai key is stored Windows-DPAPI-encrypted (CurrentUser scope) at
// secrets/fal_key.enc — no plaintext key lives on disk. Only the same Windows
// user on this machine can decrypt it; copied elsewhere the blob is useless.
const ENC_PATH = join(ROOT, "secrets", "fal_key.enc");
let _cached; // undefined until first resolve; then string ("" = unavailable)

function dpapiDecryptFile(path) {
  const ps =
    "$ErrorActionPreference='Stop';" +
    "Add-Type -AssemblyName System.Security;" +
    `$b=[Convert]::FromBase64String((Get-Content -Raw -LiteralPath '${path}'));` +
    "$p=[System.Security.Cryptography.ProtectedData]::Unprotect($b,$null,'CurrentUser');" +
    "[Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($p))";
  return execFileSync(
    "powershell",
    ["-NoProfile", "-NonInteractive", "-Command", ps],
    { encoding: "utf8" },
  ).trim();
}

// Returns the fal.ai key. Priority: process.env.FAL_KEY (override) > encrypted
// file. Result is cached and mirrored into process.env so existing callers keep
// working. Returns "" if neither yields a key — a decrypt failure just disables
// AI images (gradient fallback) rather than crashing the nightly job.
export function loadFalKey() {
  const fromEnv = process.env.FAL_KEY && process.env.FAL_KEY.trim();
  if (fromEnv) return fromEnv;
  if (_cached !== undefined) return _cached;
  let key = "";
  if (existsSync(ENC_PATH)) {
    try {
      key = dpapiDecryptFile(ENC_PATH);
    } catch {
      key = "";
    }
  }
  _cached = key;
  if (key) process.env.FAL_KEY = key;
  return key;
}
