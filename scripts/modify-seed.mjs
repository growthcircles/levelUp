import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const APP_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

const content = readFileSync(join(APP_ROOT, "scripts", "run-reset.mjs"), "utf8");
const modified = content
  .replace("async function reset()", "async function seed()")
  .replace("console.log(\"Reset done\")", "console.log(\"Seeding complete!\")")
  .replace("await reset()", "await seed()")
  .replace("console.log(\"Reset done\")", "console.log(\"Seeding complete!\")");

writeFileSync(join(APP_ROOT, "scripts", "run-seed.mjs"), modified);
console.log("Modified seed script");