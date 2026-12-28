/**
 * Re-encode a course clip to a size a phone can afford.
 *
 * Source clips arrive at a broadcast bitrate. The demo opening clip was 8.7 Mbps
 * for 720p, which is roughly 65 MB for a minute; a phone on 3G needs about
 * 0.6 Mbps. This applies the delivery profile the app uses:
 *
 *   - H.264 High profile, yuv420p, so every Android and iOS browser plays it
 *   - CRF 30, a quality target that lands near 0.6 Mbps on this kind of footage
 *   - AAC 64 k mono, because phone speakers cannot reveal more
 *   - +faststart, so the moov atom is at the front and playback starts before
 *     the whole file has downloaded
 *
 * Run it on every clip before it goes into public/videos.
 *
 * Usage:  node scripts/optimize-video.mjs <input.mp4> [output.mp4] [--profile small|balanced|sharp]
 *
 * Profiles:
 *   small      480 px wide  (~3 MB for 60 s)   data-saver, softer on labels
 *   balanced   540 px wide  (~5 MB for 60 s)   default, good on phone screens
 *   sharp      720 px wide  (~8 MB for 60 s)   crisp, keeps small text readable
 *
 * Needs:  ffmpeg on PATH  (winget install Gyan.FFmpeg)
 */

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";

const input = process.argv[2];
if (!input || !existsSync(input)) {
  console.error("Usage: node scripts/optimize-video.mjs <input.mp4> [output.mp4] [--profile small|balanced|sharp]");
  process.exit(1);
}

// Optional --profile flag (small=480, balanced=540, sharp=720).
const profileFlagIdx = process.argv.indexOf("--profile");
const profile = profileFlagIdx >= 0 ? process.argv[profileFlagIdx + 1] : "balanced";
const WIDTH = profile === "small" ? 480 : profile === "sharp" ? 720 : 540;

// Output: explicit path, else <name>.<profile>.opt.mp4 next to input.
// Anything after --profile (and its value) that isn't a flag is the output.
let output = "";
for (let i = 3; i < process.argv.length; i++) {
  if (process.argv[i] === "--profile") {
    i++; // skip the profile value
  } else if (!process.argv[i].startsWith("--")) {
    output = process.argv[i];
    break;
  }
}
if (!output) {
  output = join(dirname(input), `${basename(input, extname(input))}.${profile}.opt.mp4`);
}

const args = [
  "-hide_banner",
  "-loglevel",
  "error",
  "-y",
  "-i",
  input,
  // Downscale to the profile width, keeping aspect ratio and an even height.
  "-vf",
  `scale=${WIDTH}:-2`,
  "-c:v",
  "libx264",
  "-profile:v",
  "high",
  "-pix_fmt",
  "yuv420p",
  "-crf",
  "30",
  "-preset",
  "slow",
  "-movflags",
  "+faststart",
  "-c:a",
  "aac",
  "-b:a",
  "64k",
  "-ac",
  "1",
  output,
];

const result = spawnSync(process.env.FFMPEG ?? "ffmpeg", args, { stdio: "inherit" });
if (result.error) {
  console.error(
    "Could not run ffmpeg. Install it (winget install Gyan.FFmpeg) or set FFMPEG to its full path.",
  );
  process.exit(1);
}
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`Wrote ${output}`);
