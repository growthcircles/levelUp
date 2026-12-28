import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const APP_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const f = join(APP_ROOT, "scripts", "run-seed.mjs");

const content = `console.log("test")`;

writeFileSync(f, content);
console.log("Seed script written");