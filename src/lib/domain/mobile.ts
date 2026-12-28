/**
 * Mobile numbers as identity, 03-design-document.md 1.3 and 2.2.
 *
 * The number is the login identifier, so it must be stored one way and accepted
 * in many. Learners type spaces, dashes, a leading zero, or no country code at
 * all. Normalisation happens once, on the way in, and nothing downstream has to
 * guess (1.3.2, 1.3.3).
 *
 * Masking exists because the number is used in lists and exports, and a staff
 * mobile is personal data (1.3.13, AC-46).
 */

/** Country dialling codes we accept as already present. */
const DIAL_CODES = ["971", "966", "974", "973", "968", "965", "962", "961", "20", "44", "1", "91", "92", "880", "63", "62", "60", "65"];

export interface NormaliseResult {
  ok: boolean;
  /** E.164, for example +966501234567, when ok. */
  e164?: string;
  reason?: string;
}

/**
 * Normalise a typed number to E.164.
 *
 * `defaultCountry` supplies the dialling code when the learner omits it, which
 * is the common case for a local audience. A leading zero is stripped when a
 * country code is applied, because that is how local numbers are written.
 */
export function normaliseMobile(
  input: string,
  defaultDialCode: string,
): NormaliseResult {
  const trimmed = String(input ?? "").trim();
  if (!trimmed) return { ok: false, reason: "empty" };

  // Keep digits and a possible leading plus.
  const hadPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return { ok: false, reason: "no digits" };
  if (digits.length > 15) return { ok: false, reason: "too long" };

  const dial = defaultDialCode.replace(/\D/g, "");

  // Already international: the plus, or a known code at the front.
  if (hadPlus) {
    if (digits.length < 8) return { ok: false, reason: "too short" };
    return { ok: true, e164: `+${digits}` };
  }

  const knownCode = DIAL_CODES.filter((c) => digits.startsWith(c)).sort(
    (a, b) => b.length - a.length,
  )[0];

  // A national number with a trunk zero: replace it with the default code.
  if (digits.startsWith("0") && dial) {
    const national = digits.replace(/^0+/, "");
    if (national.length < 6) return { ok: false, reason: "too short" };
    return { ok: true, e164: `+${dial}${national}` };
  }

  // No trunk zero, but it already looks international.
  if (knownCode && digits.length >= 10) {
    return { ok: true, e164: `+${digits}` };
  }

  // A bare national number: apply the default code.
  if (dial && digits.length >= 6 && digits.length <= 12) {
    return { ok: true, e164: `+${dial}${digits}` };
  }

  return { ok: false, reason: "unrecognised format" };
}

/**
 * Masked form for display and export: the country code, the first two digits of
 * the national number, and the last four. Everything between becomes asterisks,
 * so a composite is unmistakably a mask (1.3.13, AC-46).
 *
 * For example +966501234567 becomes "+966 50 *** 4567".
 */
export function maskMobile(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  if (digits.length < 8) return "***";

  const code = DIAL_CODES.filter((c) => digits.startsWith(c)).sort(
    (a, b) => b.length - a.length,
  )[0];

  const cc = code ?? "";
  const national = cc ? digits.slice(cc.length) : digits;

  // Too short to split meaningfully: show only the tail.
  if (national.length < 7) {
    return `+${cc} ${"*".repeat(Math.max(0, national.length - 4))}${national.slice(-4)}`.trim();
  }

  const head = national.slice(0, 2);
  const tail = national.slice(-4);
  return `+${cc} ${head} *** ${tail}`.trim();
}

/**
 * The internal email used to hold the credential in Supabase Auth.
 *
 * Supabase Auth is authoritative for identity, and its password flow needs an
 * email or phone identifier. Learners have a mobile number, not email, so the
 * number is mapped to a synthetic address on a domain we own. No mail is ever
 * sent to it, because the account is created confirmed.
 */
export function syntheticEmail(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  return `${digits}@learners.levelup.invalid`;
}

/** Recover the number from the synthetic email, for lookups and audit. */
export function mobileFromSyntheticEmail(email: string): string | null {
  const match = /^(\d{8,15})@learners\.levelup\.invalid$/.exec(email);
  if (!match || !match[1]) return null;
  return `+${match[1]}`;
}