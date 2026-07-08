import { Config } from "@remotion/cli/config";

// Low-RAM machine (7.3 GB): keep concurrency small. Programmatic renders
// (src/steps/04-render.mjs) pass their own concurrency from config.json.
Config.setVideoImageFormat("jpeg");
Config.setConcurrency(2);
Config.setChromiumOpenGlRenderer("angle");
Config.setOverwriteOutput(true);
