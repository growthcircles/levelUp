/**
 * Colour contrast, WCAG 2.1 and AC-60.
 *
 * The palette document requires every foreground and background pair actually
 * used to be measured, not assumed. This module holds the maths and the matrix of
 * pairs the stylesheet relies on, so a token change that breaks a pairing fails a
 * test rather than shipping unreadable text.
 *
 * Two thresholds, from AC-60:
 *   4.5 to 1 for text below 18.66 px regular or 24 px bold
 *   3.0 to 1 for large text, and for icons, boundaries and chart marks
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Parse `#rrggbb`, which is the only form the stylesheet uses. */
export function parseHex(hex: string): Rgb | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = match[1]!;
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  };
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance, WCAG 2.1 section 1.4.3. */
export function luminance(rgb: Rgb): number {
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** Contrast ratio, from 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export type PairRole = "text" | "large" | "graphic";

/** The threshold each role must clear. */
export function thresholdFor(role: PairRole): number {
  return role === "text" ? 4.5 : 3.0;
}

export interface ColorPair {
  name: string;
  fg: string;
  bg: string;
  role: PairRole;
  /** Why this pair exists, so a failure can be acted on. */
  usedBy: string;
}

/**
 * Every pair the stylesheet actually puts together.
 *
 * Kept as a list rather than derived from the CSS, because a pair that is
 * genuinely used but missing from this list is the failure mode being guarded
 * against. Adding a colour combination to the app means adding it here.
 */
export const COLOR_PAIRS: readonly ColorPair[] = [
  // ---- OLED black theme: body text on the true-black canvas and the dark surface
  { name: "ink on canvas", fg: "#e8eef2", bg: "#000000", role: "text", usedBy: "body copy" },
  { name: "ink on surface", fg: "#e8eef2", bg: "#0e1418", role: "text", usedBy: "card copy" },
  { name: "ink-soft on canvas", fg: "#9aa8b2", bg: "#000000", role: "text", usedBy: "muted copy" },
  { name: "ink-soft on surface", fg: "#9aa8b2", bg: "#0e1418", role: "text", usedBy: "muted copy on cards" },
  { name: "ink-soft on teal tint", fg: "#9aa8b2", bg: "#0d2a2d", role: "text", usedBy: "muted copy in tinted blocks" },
  { name: "ink-soft on orange tint", fg: "#9aa8b2", bg: "#33230f", role: "text", usedBy: "mission fine print" },

  // ---- headings
  { name: "navy on canvas", fg: "#e9f1f7", bg: "#000000", role: "large", usedBy: "page headings" },
  { name: "navy on surface", fg: "#e9f1f7", bg: "#0e1418", role: "large", usedBy: "card headings" },

  // ---- teal, the action colour
  { name: "white on teal-fill", fg: "#ffffff", bg: "#0e8386", role: "large", usedBy: "primary button" },
  { name: "teal-deep on surface", fg: "#5fd6d9", bg: "#0e1418", role: "text", usedBy: "links and labels" },
  { name: "teal-deep on canvas", fg: "#5fd6d9", bg: "#000000", role: "text", usedBy: "links on the page" },
  { name: "teal-deep on teal tint", fg: "#5fd6d9", bg: "#0d2a2d", role: "text", usedBy: "chips and calibration line" },
  { name: "teal on surface", fg: "#13989b", bg: "#0e1418", role: "graphic", usedBy: "progress bar and stage rings" },
  { name: "teal on teal tint", fg: "#13989b", bg: "#0d2a2d", role: "graphic", usedBy: "confidence icons" },

  // ---- orange, the earned colour
  { name: "orange-deep on orange tint", fg: "#ffb168", bg: "#33230f", role: "text", usedBy: "streak chip and mission eyebrow" },
  { name: "orange-deep on surface", fg: "#ffb168", bg: "#0e1418", role: "text", usedBy: "earned labels" },
  { name: "navy-deep on orange", fg: "#172f44", bg: "#f5820f", role: "large", usedBy: "earned button label" },
  // The gradient call to action runs bright orange to red, so the label is tested
  // against each stop rather than against an average. White failed on the light
  // end at 2.19; black clears 4.5 on all three.
  { name: "gradient label on stop 1", fg: "#000000", bg: "#f59b1b", role: "text", usedBy: "primary gradient button, light end" },
  { name: "gradient label on stop 2", fg: "#000000", bg: "#ef6b2a", role: "text", usedBy: "primary gradient button, middle" },
  { name: "gradient label on stop 3", fg: "#000000", bg: "#e52420", role: "text", usedBy: "primary gradient button, red end" },
  // The raw orange token is a fill only, never a foreground: it appears solely as
  // the background of .btn-earned. An orange-on-canvas pair would measure 2.41 and
  // has no place in the app, so it is deliberately absent rather than tolerated.

  // ---- red, reserved for errors
  { name: "white on red", fg: "#ffffff", bg: "#e52420", role: "large", usedBy: "danger button" },
  { name: "red-deep on red tint", fg: "#ff7b76", bg: "#3a1618", role: "text", usedBy: "error message" },
  { name: "red-deep on surface", fg: "#ff7b76", bg: "#0e1418", role: "text", usedBy: "offline status" },

  // ---- boundaries, which need 3 to 1 to be perceivable
  { name: "line-strong on surface", fg: "#5a6a73", bg: "#0e1418", role: "graphic", usedBy: "input and option borders" },
  { name: "line-strong on canvas", fg: "#5a6a73", bg: "#000000", role: "graphic", usedBy: "dashed locked badge border" },
] as const;

/** Forbidden pairing, recorded so it cannot be reintroduced. */
export const FORBIDDEN_PAIRS: ReadonlyArray<{ name: string; fg: string; bg: string }> = [
  {
    name: "white on orange",
    fg: "#ffffff",
    bg: "#f5820f",
  },
] as const;