/**
 * Accessibility gates that can be measured without a browser.
 *
 * Encodes AC-60, AC-62 and AC-107:
 *
 *   every colour pair the stylesheet uses clears its threshold
 *   correct and incorrect feedback each carry a non-colour signal
 *   the learner bundle contains no webfont
 *
 * These read real files rather than fixtures, so a token change or a new font
 * import fails here instead of shipping.
 */

import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

import {
  COLOR_PAIRS,
  FORBIDDEN_PAIRS,
  contrast,
  parseHex,
  thresholdFor,
} from "./contrast.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, "..", "..", "..");
const CSS_PATH = join(APP, "src", "app", "globals.css");

/** The three literal stops of the primary gradient button. */
const GRADIENT_STOPS = ["#f59b1b", "#ef6b2a", "#e52420"];

/** Colour tokens declared in :root, as name to hex. */
function readTokens(): Map<string, string> {
  const css = readFileSync(CSS_PATH, "utf8");
  const tokens = new Map<string, string>();
  const pattern = /--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(css)) !== null) {
    tokens.set(match[1]!, match[2]!);
  }
  return tokens;
}

describe("contrast: the maths matches WCAG (AC-60)", () => {
  it("black on white is 21 to 1", () => {
    const ratio = contrast({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 });
    assert.ok(Math.abs(ratio - 21) < 0.01, `got ${ratio}`);
  });

  it("a colour against itself is 1 to 1", () => {
    const grey = { r: 86, g: 100, b: 112 };
    assert.ok(Math.abs(contrast(grey, grey) - 1) < 0.001);
  });

  it("is symmetric, so argument order cannot change a verdict", () => {
    const a = { r: 32, g: 64, b: 88 };
    const b = { r: 244, g: 247, b: 249 };
    assert.equal(contrast(a, b), contrast(b, a));
  });

  it("uses 4.5 for text and 3.0 for large or graphic", () => {
    assert.equal(thresholdFor("text"), 4.5);
    assert.equal(thresholdFor("large"), 3.0);
    assert.equal(thresholdFor("graphic"), 3.0);
  });

  it("rejects a malformed hex rather than guessing", () => {
    assert.equal(parseHex("#fff"), null);
    assert.equal(parseHex("teal"), null);
    assert.deepEqual(parseHex("#13989b"), { r: 19, g: 152, b: 155 });
  });
});

describe("contrast: every pair in the matrix passes (AC-60)", () => {
  it("covers a meaningful number of pairs", () => {
    assert.ok(COLOR_PAIRS.length >= 20, "the matrix should cover the whole app");
  });

  it("each declared pair clears its threshold", () => {
    const failures: string[] = [];

    for (const pair of COLOR_PAIRS) {
      const fg = parseHex(pair.fg);
      const bg = parseHex(pair.bg);
      assert.ok(fg && bg, `${pair.name}: both colours must be hex`);

      const ratio = contrast(fg, bg);
      const need = thresholdFor(pair.role);
      if (ratio < need) {
        failures.push(
          `${pair.name} (${pair.usedBy}): ${ratio.toFixed(2)} needs ${need}`,
        );
      }
    }

    assert.deepEqual(failures, [], `contrast failures:\n${failures.join("\n")}`);
  });

  it("the matrix matches the tokens actually shipped", () => {
    // If a token is retuned and the matrix still holds the old value, the gate is
    // measuring something that no longer exists.
    const tokens = readTokens();
    const byHex = new Map([...tokens.entries()].map(([name, hex]) => [hex.toLowerCase(), name]));

    const stale: string[] = [];
    for (const pair of COLOR_PAIRS) {
      for (const hex of [pair.fg, pair.bg]) {
        const lower = hex.toLowerCase();
        // White and black are used directly as extremes rather than as tokens.
        if (lower === "#ffffff" || lower === "#000000") continue;
        // Gradient stops are literal values in the button rule, not tokens.
        if (GRADIENT_STOPS.includes(lower)) continue;
        if (!byHex.has(lower)) stale.push(`${pair.name}: ${hex} is not a token`);
      }
    }
    assert.deepEqual(stale, [], `pairs using colours that are not tokens:\n${stale.join("\n")}`);
  });

  it("the forbidden pairing is genuinely below 3 to 1, so the rule is not superstition", () => {
    for (const pair of FORBIDDEN_PAIRS) {
      const ratio = contrast(parseHex(pair.fg)!, parseHex(pair.bg)!);
      assert.ok(
        ratio < 3,
        `${pair.name} is ${ratio.toFixed(2)}; if it passes now, the rule needs revisiting`,
      );
    }
  });
});

describe("typography: no webfont in the learner bundle (AC-107)", () => {
  it("declares no @font-face rule", () => {
    const css = readFileSync(CSS_PATH, "utf8");
    assert.doesNotMatch(css, /@font-face/, "a webfont would break the bundle budget");
  });

  it("references no font file by URL", () => {
    const css = readFileSync(CSS_PATH, "utf8");
    assert.doesNotMatch(css, /url\([^)]*\.(woff2?|ttf|otf|eot)/i);
  });

  it("ships no font files in public", () => {
    const found: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
        } else if (/\.(woff2?|ttf|otf|eot)$/i.test(entry)) {
          found.push(full);
        }
      }
    };
    walk(join(APP, "public"));
    assert.deepEqual(found, [], `font files found: ${found.join(", ")}`);
  });

  it("uses the system font stack", () => {
    const css = readFileSync(CSS_PATH, "utf8");
    assert.match(css, /--font-sans:\s*-apple-system/);
    assert.match(css, /BlinkMacSystemFont/);
  });
});

describe("feedback: correct and incorrect carry a non-colour signal (AC-62)", () => {
  const runner = readFileSync(
    join(APP, "src", "components", "learner", "DailyChallengeRunner.tsx"),
    "utf8",
  );

  it("states the verdict in words as well as colour", () => {
    // Colour alone fails a colour-blind learner, so the outcome is written out.
    assert.match(runner, /"Correct"/, "the correct verdict must be text");
    assert.match(runner, /"Incorrect"/, "the incorrect verdict must be text");
  });

  it("pairs the verdict with a different icon per outcome", () => {
    assert.match(runner, /TickIcon/, "correct uses a tick");
    assert.match(runner, /CrossIcon/, "incorrect uses a cross");
  });

  it("marks the verdict icon as decorative, since the words carry the meaning", () => {
    assert.match(runner, /aria-hidden="true"/);
  });

  it("reveals the right answer in words when the learner was wrong", () => {
    assert.match(
      runner,
      /The correct answer was/,
      "a wrong answer must show the correct one in text, not only by highlighting",
    );
  });
});
