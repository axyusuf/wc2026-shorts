import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import dotenv from "dotenv";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

dotenv.config({ path: join(ROOT, ".env") });

export function loadConfig() {
  return JSON.parse(readFileSync(join(ROOT, "config.json"), "utf8"));
}

export function loadData(relName) {
  return JSON.parse(readFileSync(join(ROOT, "data", relName), "utf8"));
}
