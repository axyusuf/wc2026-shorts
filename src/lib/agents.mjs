import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.mjs";

// Returns the body of a .claude/agents/<name>.md file with YAML frontmatter
// stripped. This single source of truth is used both as an interactive
// subagent AND as the system prompt fed to `claude -p` by the pipeline.
export function agentPrompt(name) {
  const raw = readFileSync(join(ROOT, ".claude", "agents", `${name}.md`), "utf8");
  const m = raw.match(/^---[\s\S]*?---\s*/);
  return (m ? raw.slice(m[0].length) : raw).trim();
}
