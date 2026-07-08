import { appendFileSync } from "node:fs";

export function makeLogger(logFile = null) {
  const ts = () => new Date().toISOString();
  const fmt = (a) => (typeof a === "string" ? a : JSON.stringify(a));
  const write = (level, args) => {
    const line = `[${ts()}] ${level} ${args.map(fmt).join(" ")}`;
    // eslint-disable-next-line no-console
    console.log(line);
    if (logFile) {
      try {
        appendFileSync(logFile, line + "\n");
      } catch {
        /* ignore log write failures */
      }
    }
  };
  return {
    info: (...a) => write("INFO", a),
    warn: (...a) => write("WARN", a),
    error: (...a) => write("ERR ", a),
  };
}
