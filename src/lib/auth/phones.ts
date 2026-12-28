import "server-only";

import { normaliseMobile } from "../domain/mobile.ts";
import type { NormaliseResult } from "../domain/mobile.ts";

/** The default dialling code per organisation, from `organisations.default_country`. */
const COUNTRY_DIAL: Record<string, string> = {
  GB: "44",
  SA: "966",
  AE: "971",
  QA: "974",
  KW: "965",
  BH: "973",
  OM: "968",
  JO: "962",
  LB: "961",
  EG: "20",
  IN: "91",
  PK: "92",
  BD: "880",
  PH: "63",
  ID: "62",
  MY: "60",
  SG: "65",
};

export function dialCodeFor(country: string | null | undefined): string {
  const key = (country ?? "GB").toUpperCase();
  return COUNTRY_DIAL[key] ?? "44";
}

/**
 * Normalise a learner-entered number using the organisation's default country.
 * A learner may already have typed a country code, in which case it is kept.
 */
export function normaliseForOrg(
  input: string,
  defaultCountry: string | null | undefined,
): NormaliseResult {
  return normaliseMobile(input, dialCodeFor(defaultCountry));
}