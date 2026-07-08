// One-time YouTube OAuth via the loopback flow (fully scriptable).
// Run:  node src/steps/auth-youtube.mjs
// Prints AUTH_URL, starts a local server, waits for Google's redirect with the
// code, exchanges it, and saves the token to secrets/youtube_token.json.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import http from "node:http";
import { google } from "googleapis";
import { ROOT } from "../lib/config.mjs";

// Needs full youtube scope (not just youtube.upload) so the pipeline can publish
// videos public via videos.update after the unlisted upload.
const SCOPES = ["https://www.googleapis.com/auth/youtube"];
const PORT = 53682;

const clientSecretPath = () =>
  process.env.YOUTUBE_CLIENT_SECRET_FILE
    ? join(ROOT, process.env.YOUTUBE_CLIENT_SECRET_FILE)
    : join(ROOT, "secrets", "client_secret.json");
const tokenPath = () =>
  process.env.YOUTUBE_TOKEN_FILE
    ? join(ROOT, process.env.YOUTUBE_TOKEN_FILE)
    : join(ROOT, "secrets", "youtube_token.json");

async function main() {
  const raw = JSON.parse(readFileSync(clientSecretPath(), "utf8"));
  const c = raw.installed || raw.web;
  const redirect = `http://localhost:${PORT}/`;
  const oauth = new google.auth.OAuth2(c.client_id, c.client_secret, redirect);
  const url = oauth.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
  });
  console.log("AUTH_URL: " + url);

  const code = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const u = new URL(req.url, redirect);
        const code = u.searchParams.get("code");
        const err = u.searchParams.get("error");
        if (code) {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(
            "<h2>WC2026 Shorts: authorization received. You can close this tab.</h2>",
          );
          server.close();
          resolve(code);
        } else if (err) {
          res.writeHead(400);
          res.end("error: " + err);
          server.close();
          reject(new Error(err));
        } else {
          res.writeHead(404);
          res.end("waiting");
        }
      } catch (e) {
        res.writeHead(500);
        res.end(String(e));
      }
    });
    server.listen(PORT, () => console.log("LISTENING on " + PORT));
    setTimeout(() => {
      server.close();
      reject(new Error("timeout waiting for OAuth redirect"));
    }, 240000);
  });

  const { tokens } = await oauth.getToken(code);
  mkdirSync(dirname(tokenPath()), { recursive: true });
  writeFileSync(tokenPath(), JSON.stringify(tokens, null, 2));
  console.log("TOKEN_SAVED: " + tokenPath());
  process.exit(0);
}

main().catch((e) => {
  console.error("AUTH_FAILED: " + (e?.message || e));
  process.exit(1);
});
