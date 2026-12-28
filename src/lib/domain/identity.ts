import { syntheticEmail } from "./mobile.ts";

/**
 * Which identity a person typed.
 *
 * One field serves both audiences, so the app decides from the input rather than
 * making the learner choose a tab first. An office worker types an address, a
 * frontline learner types a number, and neither has to know which kind of user
 * the system thinks they are.
 */
export type Identity =
  | { kind: "email"; email: string }
  | { kind: "mobile"; raw: string };

/** Deliberately loose. Real validation happens by looking the record up. */
export function parseIdentity(raw: string): Identity | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.includes("@")) {
    const email = trimmed.toLowerCase();
    // One @, something either side, a dot in the domain. Enough to reject a
    // typo like "ahmed@" without pretending to be a full RFC validator.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
    return { kind: "email", email };
  }

  return { kind: "mobile", raw: trimmed };
}

/**
 * The address Supabase Auth stores for this person.
 *
 * A mobile learner has no real address, so a synthetic one on a domain we own is
 * used and no mail is ever sent to it. An email learner gets their real address,
 * which is what lets password reset mail reach them.
 */
export function authEmailFor(
  identity: Identity,
  e164: string | null,
): string | null {
  if (identity.kind === "email") return identity.email;
  return e164 ? syntheticEmail(e164) : null;
}