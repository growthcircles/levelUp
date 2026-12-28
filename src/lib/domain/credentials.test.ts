/**
 * Mobile number and credential tests.
 * Encodes 1.3, 1.6, 8.5.2, AC-46, AC-74, AC-75.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  checkPassword,
  generateClaimCode,
  hashSecret,
  normaliseClaimCode,
  verifySecret,
  AUTH_FAILURE_MESSAGE,
  CLAIM_CODE_LENGTH,
} from "./credentials.ts";
import {
  maskMobile,
  mobileFromSyntheticEmail,
  normaliseMobile,
  syntheticEmail,
} from "./mobile.ts";

describe("mobile: normalisation (1.3.2, 1.3.3)", () => {
  const SA = "966";

  it("applies the default country code to a bare national number", () => {
    assert.equal(normaliseMobile("501234567", SA).e164, "+966501234567");
  });

  it("replaces a trunk zero with the country code", () => {
    assert.equal(normaliseMobile("0501234567", SA).e164, "+966501234567");
  });

  it("accepts spaces, dashes and brackets", () => {
    assert.equal(normaliseMobile("+966 50-123-4567", SA).e164, "+966501234567");
    assert.equal(normaliseMobile("(050) 123 4567", SA).e164, "+966501234567");
  });

  it("accepts a number that already carries the country code", () => {
    assert.equal(normaliseMobile("966501234567", SA).e164, "+966501234567");
  });

  it("accepts a leading plus", () => {
    assert.equal(normaliseMobile("+44 7700 900123", "44").e164, "+447700900123");
  });

  it("refuses empty and junk input", () => {
    assert.equal(normaliseMobile("", SA).ok, false);
    assert.equal(normaliseMobile("   ", SA).ok, false);
    assert.equal(normaliseMobile("abc", SA).ok, false);
  });

  it("refuses something far too long", () => {
    assert.equal(normaliseMobile("1234567890123456", SA).ok, false);
  });

  it("is idempotent: normalising a normalised number changes nothing", () => {
    const once = normaliseMobile("0501234567", SA).e164!;
    assert.equal(normaliseMobile(once, SA).e164, once);
  });
});

describe("mobile: masking (1.3.13, AC-46)", () => {
  it("masks the middle and keeps the tail readable", () => {
    assert.equal(maskMobile("+966501234567"), "+966 50 *** 4567");
  });

  it("keeps the country code visible", () => {
    assert.match(maskMobile("+447700900123"), /^\+44 /);
  });

  it("never returns the full number", () => {
    const masked = maskMobile("+966501234567");
    assert.equal(masked.includes("501234567"), false);
    assert.equal(masked.includes("4567"), true, "last four may show");
  });

  it("returns a placeholder for something too short", () => {
    assert.equal(maskMobile("+96612"), "***");
  });
});

describe("mobile: the synthetic credential address", () => {
  it("round-trips a number through the internal email", () => {
    const email = syntheticEmail("+966501234567");
    assert.equal(email, "966501234567@learners.levelup.invalid");
    assert.equal(mobileFromSyntheticEmail(email), "+966501234567");
  });

  it("refuses an address that is not one of ours", () => {
    assert.equal(mobileFromSyntheticEmail("someone@example.com"), null);
  });

  it("never uses a routable domain", () => {
    assert.match(syntheticEmail("+966501234567"), /\.invalid$/);
  });
});

describe("credentials: claim codes (1.6.1)", () => {
  it("generates the stated length from an unambiguous alphabet", () => {
    for (let i = 0; i < 50; i += 1) {
      const code = generateClaimCode();
      assert.equal(code.length, CLAIM_CODE_LENGTH);
      assert.match(code, /^[A-HJ-NP-Z2-9]+$/);
    }
  });

  it("does not repeat across many draws", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i += 1) seen.add(generateClaimCode());
    assert.ok(seen.size > 490, `only ${seen.size} distinct codes in 500`);
  });

  it("normalises a typed code: case, spaces and dashes", () => {
    assert.equal(normaliseClaimCode("abcd-efgh"), "ABCDEFGH");
    assert.equal(normaliseClaimCode(" ABC DEFGH "), "ABCDEFGH");
  });
});

describe("credentials: hashing (8.5.5)", () => {
  it("verifies the right secret and refuses the wrong one", () => {
    const stored = hashSecret("hunter22");
    assert.equal(verifySecret("hunter22", stored), true);
    assert.equal(verifySecret("hunter23", stored), false);
  });

  it("never stores the secret in plain text", () => {
    const stored = hashSecret("hunter22");
    assert.equal(stored.includes("hunter22"), false);
    assert.match(stored, /^scrypt\$/);
  });

  it("produces a different hash for the same secret each time, so salts work", () => {
    assert.notEqual(hashSecret("hunter22"), hashSecret("hunter22"));
  });

  it("refuses a malformed stored value rather than throwing", () => {
    assert.equal(verifySecret("x", ""), false);
    assert.equal(verifySecret("x", "not-a-hash"), false);
    assert.equal(verifySecret("x", "scrypt$0$aaa$bbb"), false);
    assert.equal(verifySecret("x", "md5$1$aaa$bbb"), false);
  });

  it("is case sensitive", () => {
    const stored = hashSecret("Hunter22");
    assert.equal(verifySecret("hunter22", stored), false);
  });
});

describe("credentials: password rules (1.6.1a, AC-75)", () => {
  it("accepts six characters and a six digit PIN", () => {
    assert.equal(checkPassword("abcdef").ok, true);
    assert.equal(checkPassword("482915").ok, true);
  });

  it("refuses fewer than six", () => {
    assert.equal(checkPassword("12345").ok, false);
  });

  it("refuses the obvious PINs", () => {
    assert.equal(checkPassword("123456").ok, false);
    assert.equal(checkPassword("000000").ok, false);
    assert.equal(checkPassword("999999").ok, false);
  });

  it("refuses a single repeated digit at any length", () => {
    assert.equal(checkPassword("7777777").ok, false);
  });

  it("refuses the learner's own number", () => {
    const r = checkPassword("501234", { mobileE164: "+966501234567" });
    assert.equal(r.ok, false);
  });

  it("refuses the learner's own name", () => {
    assert.equal(checkPassword("Rajesh", { name: "Rajesh" }).ok, false);
  });

  it("does not demand symbols or capitals", () => {
    assert.equal(checkPassword("shelfcheck").ok, true);
  });
});

describe("credentials: the single failure message (AC-03)", () => {
  it("does not reveal whether a number exists, is claimed, or the password is wrong", () => {
    const text = AUTH_FAILURE_MESSAGE.toLowerCase();
    for (const giveaway of ["not found", "does not exist", "already claimed", "wrong password", "unregistered"]) {
      assert.equal(text.includes(giveaway), false, `leaks: ${giveaway}`);
    }
    assert.match(text, /try again/);
  });
});