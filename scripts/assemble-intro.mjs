/**
 * Assemble the intro video from its scenes, then lay the sound bed on top.
 *
 * Scenes come from a generative video tool, one file per scene, and they may
 * differ in resolution or frame rate. This normalises each scene to the course
 * canvas — 720x1280, 24 fps, yuv420p — by scaling to fit and padding the edges,
 * so nothing is cropped and the cut does not jump. Scenes are joined in filename
 * order, so name them scene-01.mp4, scene-02.mp4, ...
 *
 * The sound bed is not just the voice-over. The intro runs about 60 s, the VO
 * about 35 s, and the difference is deliberate: pauses between lines and music
 * underneath. So the audio graph is:
 *
 *   - the VO, optionally delayed by --vo-delay seconds;
 *   - the BGM, looped to cover the whole video and ducked under the VO;
 *   - both mixed, then padded, and the output cut to the video length so the
 *     result is exactly as long as the picture, not as long as the VO.
 *
 * The final mix is AAC, 48 kHz, mono. Run scripts/optimize-video.mjs on the
 * master this writes to produce the delivery file the app serves.
 *
 * Usage:
 *   node scripts/assemble-intro.mjs <scenesDir> [--vo <file>] [--bgm <file>]
 *        [--vo-delay <sec>] [--bgm-volume <percent>] [--out <file>]
 *
 * ffmpeg must be on PATH, or set FFMPEG to its full path.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
if (!args[0]) {
  console.error(
    "Usage: node scripts/assemble-intro.mjs <scenesDir> [--vo <file>] [--bgm <file>] [--vo-delay <sec>] [--bgm-volume <percent>] [--out <file>]",
  );
  process.exit(1);
}

const flag = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};

const scenesDir = resolve(args[0]);
if (!existsSync(scenesDir)) {
  console.error(`No such folder: ${scenesDir}`);
  process.exit(1);
}

const voArg = flag("--vo");
const bgmArg = flag("--bgm");
const out = resolve(flag("--out", "intro-master.mp4"));
const voDelayMs = Math.round(parseFloat(flag("--vo-delay", "0")) * 1000);
const bgmVolume = (parseFloat(flag("--bgm-volume", "30")) / 100).toFixed(2);

const vo = voArg ? resolve(voArg) : null;
const bgm = bgmArg ? resolve(bgmArg) : null;
for (const [name, file] of [["voice-over", vo], ["BGM", bgm]]) {
  if (file && !existsSync(file)) {
    console.error(`No such ${name} file: ${file}`);
    process.exit(1);
  }
}

// The course canvas. Keep in step with scripts/optimize-video.mjs.
const WIDTH = 720;
const HEIGHT = 1280;
const FPS = 24;

const scenes = readdirSync(scenesDir)
  .filter((f) => /\.(mp4|mov|m4v|webm)$/i.test(f))
  .sort()
  .map((f) => join(scenesDir, f));
if (scenes.length === 0) {
  console.error(`No scene clips (*.mp4) in ${scenesDir}`);
  process.exit(1);
}

// Build the input list and remember which input index the audio files get.
const inputs = [];
let inputCount = 0;
for (const scene of scenes) {
  inputs.push("-i", scene);
  inputCount += 1;
}
const voIndex = (() => {
  if (!vo) return -1;
  inputs.push("-i", vo);
  return inputCount++;
})();
const bgmIndex = (() => {
  if (!bgm) return -1;
  // Looped so a short music bed covers the whole intro.
  inputs.push("-stream_loop", "-1", "-i", bgm);
  return inputCount++;
})();

// Video: scale each scene to fit the canvas, pad the edges, and normalise the
// frame rate and pixel format so every scene is identical for concat.
const filters = scenes.map(
  (_, i) =>
    `[${i}:v]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,` +
    `pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${FPS},format=yuv420p[v${i}]`,
);
filters.push(`${scenes.map((_, i) => `[v${i}]`).join("")}concat=n=${scenes.length}:v=1:a=0[vout]`);

// Audio: VO over a ducked BGM, padded to the video length by -shortest.
let audLabel = null;
if (voIndex >= 0 && bgmIndex >= 0) {
  filters.push(`[${voIndex}:a]adelay=${voDelayMs}:all=1,asplit=2[vo][voc]`);
  filters.push(`[${bgmIndex}:a]volume=${bgmVolume}[bgm]`);
  filters.push(`[bgm][voc]sidechaincompress=threshold=0.05:ratio=6:attack=5:release=400[bgmd]`);
  filters.push(`[vo][bgmd]amix=inputs=2:duration=longest:normalize=0,apad[aud]`);
  audLabel = "[aud]";
} else if (voIndex >= 0) {
  filters.push(`[${voIndex}:a]adelay=${voDelayMs}:all=1,apad[aud]`);
  audLabel = "[aud]";
} else if (bgmIndex >= 0) {
  filters.push(`[${bgmIndex}:a]volume=${bgmVolume},apad[aud]`);
  audLabel = "[aud]";
}

const cmd = [
  "-hide_banner",
  "-loglevel",
  "error",
  "-y",
  ...inputs,
  "-filter_complex",
  filters.join(";"),
  "-map",
  "[vout]",
];
if (audLabel) {
  cmd.push(
    "-map", audLabel,
    "-c:a", "aac", "-ar", "48000", "-ac", "1", "-b:a", "96k",
    // The padded audio is endless; -shortest ends the file with the video, so a
    // 60 s intro with a 35 s VO still produces a 60 s result.
    "-shortest",
  );
}
cmd.push(
  "-c:v", "libx264", "-profile:v", "high", "-pix_fmt", "yuv420p",
  "-crf", "18", "-movflags", "+faststart", out,
);

console.log(
  `Assembling ${scenes.length} scene(s)` +
    `${vo ? " + VO" : ""}${bgm ? " + BGM" : ""} -> ${out}`,
);

const result = spawnSync(process.env.FFMPEG ?? "ffmpeg", cmd, { stdio: "inherit" });
if (result.error) {
  console.error(
    "Could not run ffmpeg. Install it (winget install Gyan.FFmpeg) or set FFMPEG to its full path.",
  );
  process.exit(1);
}
if (result.status !== 0) process.exit(result.status ?? 1);

const kb = statSync(out).size / 1024;
console.log(`Wrote ${out} (${kb.toFixed(0)} KB). Now run scripts/optimize-video.mjs on it.`);
