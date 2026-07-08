# WC2026 Shorts — automated FIFA World Cup 2026 YouTube Shorts factory

Claude is the director. Every night it writes original scripts, voices them, renders
vertical motion-graphics Shorts, and (optionally) uploads them as private drafts —
while you sleep. **$0 running cost** (uses your Claude plan + free neural TTS), no
copyrighted footage, fully on your machine.

## Pipeline (per short)
`claude -p` script → (fact-check) → **msedge-tts** voice + word timings → **Remotion**
1080×1920 render with karaoke captions → **ffmpeg** QA/loudnorm → SEO metadata →
YouTube **private** upload.

```
src/orchestrate.mjs        # nightly batch driver (dedupe, retry, logging)
src/steps/01..07           # script, factcheck, tts, render, qa, metadata, upload
src/lib/                   # claude wrapper, config, ffmpeg resolver, schema, paths
remotion/src/              # Short.tsx + templates + word-synced Captions
data/angles.json|teams.json
.claude/agents|skills       # subagents + /make-shorts, /add-angle
output/<date>/<slug>/        # script.json, narration.mp3, words.json, video.mp4, meta.json, status.json
```

## Requirements
- Node 18+ (have v20). Internet (TTS, fonts, Claude).
- ffmpeg/ffprobe come from `ffmpeg-static`/`ffprobe-static` (installed) — no winget needed.
- Remotion downloads its own headless Chrome on first render.

## Run it
```
node src/orchestrate.mjs --count 5                 # nightly batch (default = config.shortsPerNight)
node src/orchestrate.mjs --count 1 --angle player_story --no-upload
node src/orchestrate.mjs --count 3 --no-factcheck  # skip web fact-check
```
Or use the skill in Claude Code: **/make-shorts 5**

Single steps (debug):
```
node src/steps/01-script.mjs --angle stat_shocker
node src/steps/03-tts.mjs <shortDir>
node src/steps/04-render.mjs <shortDir>
node src/steps/05-qa.mjs <shortDir>
npm run studio    # live-preview templates in Remotion Studio
```

## config.json (key fields)
- `shortsPerNight` — batch size (default 5; see quota note).
- `tts.voice` — e.g. `en-US-AndrewNeural`, `en-US-GuyNeural`, `en-US-AriaNeural`; `tts.rate` `"+6%"`.
- `video.concurrency` — Remotion render concurrency (2; lower to 1 if RAM-starved).
- `claude.model` — `claude-sonnet-4-6`; `claude.factCheck` — true/false.
- `upload.enabled` — **false by default**; when true uploads as `upload.privacyStatus` (private).

## YouTube upload (one-time setup)
1. Google Cloud Console → enable **YouTube Data API v3** → create **OAuth client (Desktop)**.
2. Save the JSON to `secrets/client_secret.json` (path in `.env`).
3. `node src/steps/07-upload.mjs --auth` → open URL, paste code → token saved to `secrets/`.
4. Set `upload.enabled: true` in config.json.
> Quota: default ~10,000 units/day ≈ **6 uploads/day**. Keep `shortsPerNight` ≤ 5–6, or request a quota increase. Uploads are **private** — review in YouTube Studio before publishing.

## Schedule it nightly
```
powershell -ExecutionPolicy Bypass -File scripts\register-task.ps1
```
Registers `WC2026-Shorts-Nightly` (daily 02:00, AC + network, runs when next available).
Test: `Start-ScheduledTask -TaskName "WC2026-Shorts-Nightly"`. Logs → `output/nightly.out.log`.

## Add content types
Edit `data/angles.json` (id, template, weight, hint) or use **/add-angle**. New visual
template → ask the **remotion-compositor** agent to add `remotion/src/templates/<Name>.tsx`
and register it in `Short.tsx`.

## ⚠️ Compliance (read once)
- **No match footage / no copyrighted music** — original graphics + neural VO + (later) royalty-free music only. The video's "FIFA archive for creators" claim does not apply to ordinary channels.
- **Monetization**: mass auto-content can be judged "inauthentic/reused" and rejected from YPP. Originality (own script + VO + graphics + analysis) is the compliant path — keep quality high, vary templates, don't spam near-identical clips.
- **Earnings**: Shorts RPM is low ($0.05–0.20 / 1k). Treat "$10k" as upside, not a guarantee.
