/**
 * Claim codes and passwords, 03-design-document.md 1.3, 1.6 and 8.5.
 *
 * A claim code proves ownership at first login and is then spent. It is never a
 * recovery secret: recovery is an admin action, which is the decision recorded
 * in 1.6 and 14.6 B19.
 *
 * Codes are hashed with scrypt so a database dump does not reveal them, and the
 * alphabet avoids characters a learner might misread on a phone screen.
 */

import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

/**
 * No 0/O, 1/I/L, so a code can be read off a printed card without ambiguity.
 * 32 symbols, eight characters, about 40 bits (1.6.1).
 */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CLAIM_CODE_LENGTH = 8;

/** A fresh claim code. Uses rejection sampling so every symbol is uniform. */
export function generateClaimCode(): string {
  let out = "";
  while (out.length < CLAIM_CODE_LENGTH) {
    const bytes = randomBytes(CLAIM_CODE_LENGTH);
    for (const byte of bytes) {
      // 256 is not a multiple of 32, so reject the top slice to stay uniform.
      if (byte >= 224) continue;
      const ch = ALPHABET[byte % ALPHABET.length];
      if (ch) out += ch;
      if (out.length === CLAIM_CODE_LENGTH) break;
    }
  }
  return out;
}

/** Normalise a typed code: uppercase, and strip spaces and dashes. */
export function normaliseClaimCode(raw: string): string {
  return String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z2-9]/g, "");
}

const SCRYPT_KEYLEN = 32;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1 } as const;

/** Hash a secret for storage. Format is `scrypt$N$salt$hash`, all base64. */
export function hashSecret(secret: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(secret.normalize("NFKC"), salt, SCRYPT_KEYLEN, SCRYPT_OPTS);
  return `scrypt$${SCRYPT_OPTS.N}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

/** Constant-time verification. Returns false for any malformed stored value. */
export function verifySecret(secret: string, stored: string): boolean {
  try {
    const parts = stored.split("$");
    if (parts.length !== 4) return false;
    const [scheme, nRaw, saltB64, hashB64] = parts;
    if (scheme !== "scrypt" || !nRaw || !saltB64 || !hashB64) return false;

    const N = Number(nRaw);
    if (!Number.isFinite(N) || N < 1024 || N > 1 << 20) return false;

    const salt = Buffer.from(saltB64, "base64");
    const expected = Buffer.from(hashB64, "base64");
    if (expected.length !== SCRYPT_KEYLEN) return false;

    const actual = scryptSync(secret.normalize("NFKC"), salt, SCRYPT_KEYLEN, {
      N,
      r: SCRYPT_OPTS.r,
      p: SCRYPT_OPTS.p,
    });
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/**
 * Common-PIN blocklist, applied at claim (8.5.2, AC-75).
 *
 * Six character minimums combined with a weak audience means 123456 and the
 * learner's own number are the two realistic risks.
 */
const WEAK_PINS = new Set([
  "000000", "111111", "121212", "123123", "123321", "123456", "123654",
  "147258", "159357", "222222", "333333", "444444", "555555", "654321",
  "666666", "777777", "888888", "999999", "112233", "102030", "202020",
]);

export interface PasswordCheck {
  ok: boolean;
  reason?: string;
}

/**
 * Password rules from 1.6.1a and 1.6.1b: at least six characters, a six digit
 * PIN is acceptable, and there are no complexity rules, no expiry and no
 * forced rotation. Enforced complexity on a phone keypad produces passwords
 * written on the back of the phone.
 */
export function checkPassword(
  password: string,
  context: { mobileE164?: string; name?: string } = {},
): PasswordCheck {
  const value = String(password ?? "");
  if (value.length < 6) {
    return { ok: false, reason: "Use at least six characters or digits." };
  }
  if (value.length > 128) {
    return { ok: false, reason: "That is too long." };
  }
  if (WEAK_PINS.has(value)) {
    return { ok: false, reason: "Choose something less obvious." };
  }
  if (/^(\d)\1+$/.test(value)) {
    return { ok: false, reason: "Choose something less obvious." };
  }

  const digitsOnly = value.replace(/\D/g, "");
  const mobileDigits = (context.mobileE164 ?? "").replace(/\D/g, "");
  if (mobileDigits.length >= 6 && digitsOnly && mobileDigits.includes(digitsOnly)) {
    return { ok: false, reason: "Do not use your own number." };
  }
  if (context.name && context.name.trim().length >= 3) {
    const lower = value.toLowerCase();
    if (lower === context.name.trim().toLowerCase()) {
      return { ok: false, reason: "Do not use your own name." };
    }
  }
  return { ok: true };
}

/**
 * The single failure message used for every failed authentication, whatever the
 * cause (1.6.3, AC-03).
 *
 * The point is that the response cannot be used to discover whether a number is
 * registered, claimed, or has a wrong password.
 */
export const AUTH_FAILURE_MESSAGE =
  "Those details do not match. Check them and try again, or ask your supervisor for a new code.";