import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../lib/config.mjs";
import { agentPrompt } from "../lib/agents.mjs";
import { runClaudeJson } from "../lib/claude.mjs";

export async function factCheck({ dir, logger = console }) {
  const cfg = loadConfig();
  const scriptPath = join(dir, "script.json");
  const script = JSON.parse(readFileSync(scriptPath, "utf8"));
  const system = agentPrompt("football-fact-checker");
  const prompt =
    "Verify this short and return the JSON object.\n\n" +
    JSON.stringify({ narration: script.narration, facts: script.facts || [] });

  let res;
  try {
    res = await runClaudeJson({
      system,
      prompt,
      model: cfg.claude?.model,
      allowedTools: ["WebSearch", "WebFetch", "Read"],
      timeoutMs: 240000,
    });
  } catch (e) {
    logger.warn(`[factcheck] failed, keeping original: ${e?.message || e}`);
    return { ok: true, skipped: true, error: String(e?.message || e) };
  }

  const fixed = (res?.narration || "").trim();
  if (fixed && fixed.length > 20 && fixed !== script.narration.trim()) {
    script.narration = fixed;
    writeFileSync(scriptPath, JSON.stringify(script, null, 2));
    logger.info(`[factcheck] applied ${(res.issues || []).length} correction(s)`);
  } else {
    logger.info(`[factcheck] ok (${(res?.issues || []).length} issue(s) noted)`);
  }
  return { ok: res?.ok !== false, issues: res?.issues || [] };
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("02-factcheck.mjs")) {
  const dir = arg("dir") || process.argv[2];
  factCheck({ dir })
    .then((r) => console.log("DONE", JSON.stringify(r)))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
