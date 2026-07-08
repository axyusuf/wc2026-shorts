import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.mjs";

export const OUTPUT = join(ROOT, "output");

const pad = (n) => String(n).padStart(2, "0");

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function slugify(s) {
  return (
    String(s)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "short"
  );
}

export function shortDir(date, slug) {
  const d = join(OUTPUT, date, slug);
  mkdirSync(d, { recursive: true });
  return d;
}
