import { execa } from "execa";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, loadConfig } from "./config.mjs";
import { sleep, isLimitErr } from "./retry.mjs";

// On Windows, claude-code ships a native bin/claude.exe. Spawning that directly
// avoids Node 20's block on launching .cmd/.bat without a shell and dodges all
// argument-quoting problems (long system prompts, quotes, newlines).
function resolveClaude(cfgCmd) {
  const c = [];
  if (cfgCmd && cfgCmd !== "claude") c.push(cfgCmd);
  if (process.platform === "win32" && process.env.APPDATA) {
    c.push(
      join(
        process.env.APPDATA,
        "npm",
        "node_modules",
        "@anthropic-ai",
        "claude-code",
        "bin",
        "claude.exe",
      ),
    );
  }
  for (const cand of c) if (existsSync(cand)) return cand;
  return cfgCmd || "claude"; // last resort: rely on PATH
}

export function extractJson(text) {
  if (!text) throw new Error("empty model output");
  let t = String(text).trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const s = t.indexOf("{");
  const e = t.lastIndexOf("}");
  if (s === -1 || e === -1 || e < s) {
    throw new Error("no JSON object in model output: " + t.slice(0, 240));
  }
  return JSON.parse(t.slice(s, e + 1));
}

async function callOpenRouterApi({ system, prompt, model }) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  let apiModel = model;
  if (!apiModel || apiModel === "claude-sonnet-4-6") {
    apiModel = "google/gemini-2.5-flash:free";
  }

  const messages = [];
  if (system) {
    messages.push({ role: "system", content: system });
  }
  messages.push({ role: "user", content: prompt });

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://github.com/bgook333/wc2026-shorts",
      "X-Title": "WC2026 Shorts Factory"
    },
    body: JSON.stringify({
      model: apiModel,
      messages: messages,
      max_tokens: 1000
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenRouter API error (${response.status}): ${errText}`);
  }

  const resJson = await response.json();
  const choice = resJson.choices?.[0];
  if (!choice || !choice.message) {
    throw new Error("Invalid OpenRouter response: " + JSON.stringify(resJson));
  }
  return choice.message.content || "";
}

async function callAnthropicApi({ system, prompt, model }) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  let apiModel = model || "claude-3-5-sonnet-20241022";
  if (apiModel === "claude-sonnet-4-6") {
    apiModel = "claude-3-5-sonnet-20241022";
  }

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: apiModel,
      max_tokens: 1000,
      system: system || undefined,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Anthropic API error (${response.status}): ${errText}`);
  }

  const resJson = await response.json();
  return resJson.content?.[0]?.text || "";
}

// weekly/usage quota or 429 won't recover within this run — retrying just
// burns minutes before the same failure (detected via the shared isLimitErr).
// Everything else (a slow/throttled response that hit the timeout, a transient
// CLI hiccup) is worth one more try.

// Run a headless `claude -p` call. Returns the assistant's final text.
// On a transient failure (timeout / CLI hiccup) it retries with backoff; a
// quota/limit error fails fast since it can't recover inside the same batch.
export async function runClaudeText({
  system,
  prompt,
  model,
  allowedTools = [],
  timeoutMs = 240000,
  retries = 2,
}) {
  const cfg = loadConfig();

  // Unified API call with fallback: Use Anthropic API as primary, and OpenRouter as backup
  if (!allowedTools || allowedTools.length === 0) {
    const hasAnthropic = !!process.env.ANTHROPIC_API_KEY;
    const hasOpenRouter = !!process.env.OPENROUTER_API_KEY;

    if (hasAnthropic) {
      try {
        let lastErr;
        for (let attempt = 0; attempt <= retries; attempt++) {
          try {
            return await callAnthropicApi({ system, prompt, model });
          } catch (e) {
            lastErr = e;
            const msg = String(e?.message || e);
            if (isLimitErr(msg) || attempt === retries) throw e;
            await sleep(10000 * (attempt + 1));
          }
        }
        throw lastErr;
      } catch (anthropicErr) {
        console.warn(`[claude-api] Anthropic API failed: ${anthropicErr?.message || anthropicErr}`);
        if (hasOpenRouter) {
          console.info(`[claude-api] Falling back to OpenRouter API (google/gemini-2.5-flash)...`);
          try {
            return await callOpenRouterApi({ system, prompt, model });
          } catch (openRouterErr) {
            console.warn(`[claude-api] OpenRouter fallback also failed: ${openRouterErr?.message || openRouterErr}. Falling back to CLI...`);
          }
        } else {
          console.warn(`[claude-api] Falling back to CLI...`);
        }
      }
    } else if (hasOpenRouter) {
      try {
        let lastErr;
        for (let attempt = 0; attempt <= retries; attempt++) {
          try {
            return await callOpenRouterApi({ system, prompt, model });
          } catch (e) {
            lastErr = e;
            const msg = String(e?.message || e);
            if (isLimitErr(msg) || attempt === retries) throw e;
            await sleep(10000 * (attempt + 1));
          }
        }
        throw lastErr;
      } catch (openRouterErr) {
        console.warn(`[claude-api] OpenRouter API failed: ${openRouterErr?.message || openRouterErr}. Falling back to CLI...`);
      }
    }
  }

  const bin = resolveClaude(cfg.claude?.cmd);
  // No bypassPermissions: creative steps use zero tools (pure completion), and
  // tool-using steps pre-authorize only safe read-only tools via --allowedTools,
  // so the headless call never needs an approval gate.
  const args = ["-p", prompt, "--output-format", "json"];
  if (system) args.push("--system-prompt", system);
  if (model) args.push("--model", model);
  if (allowedTools.length) args.push("--allowedTools", allowedTools.join(","));
  // Optional explicit permission mode for fully-unattended scheduled runs.
  if (cfg.claude?.permissionMode) args.push("--permission-mode", cfg.claude.permissionMode);

  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const { stdout } = await execa(bin, args, {
        cwd: ROOT,
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 64 * 1024 * 1024,
        // Headless: never inherit/await a stdin stream. Without this claude.exe
        // logs "no stdin data received in 3s" and, paired with a tool
        // permission gate, can hang the whole call until the timeout.
        stdin: "ignore",
      });

      let env = null;
      try {
        env = JSON.parse(stdout);
      } catch {
        /* not an envelope; treat stdout as raw text */
      }
      if (env && typeof env === "object") {
        if (env.is_error)
          throw new Error("claude returned is_error: " + (env.result || env.subtype || ""));
        return env.result ?? env.message ?? "";
      }
      return stdout;
    } catch (e) {
      lastErr = e;
      const msg = String(e?.message || e);
      // A quota/limit error won't clear mid-batch — don't waste the budget.
      if (isLimitErr(msg) || attempt === retries) throw e;
      // Linear backoff: 10s, then 20s. A fresh invocation usually returns fast
      // even when the previous one stalled long enough to hit the timeout.
      await sleep(10000 * (attempt + 1));
    }
  }
  throw lastErr;
}

// Same, but parse a single JSON object out of the result.
export async function runClaudeJson(opts) {
  const text = await runClaudeText(opts);
  return extractJson(text);
}
