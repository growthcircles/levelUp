"use client";

import { useState } from "react";

import { checkPassword } from "../../lib/domain/credentials.ts";
import {
  ArrowInlineIcon,
  LogoLockup,
} from "../../components/ui/Icons.tsx";

type Mode = "sign_in" | "claim";

/**
 * Sign in, kept deliberately minimal.
 *
 * A large logo, one line of welcome, the identity and password, and one quiet
 * link for anyone who has no password yet (the claim code path). Nothing else on
 * the screen: no product explanation, no marketing bullets, no operator entry.
 * The product story lives on the pages a signed in learner reaches, not here.
 *
 * One field takes either a mobile number or an email address, because the
 * audience is split: frontline staff have a number and office staff have an
 * address. Nobody has to pick which kind of user they are.
 *
 * One screen for both paths, 6.4. Failure messages are deliberately identical
 * across causes, so this screen cannot be used to discover whether an identity
 * is on a roster (AC-03).
 */
export function LoginForm() {
  const [mode, setMode] = useState<Mode>("sign_in");
  const [identity, setIdentity] = useState("");
  const [password, setPassword] = useState("");
  const [claimCode, setClaimCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (mode === "claim") {
      const check = checkPassword(newPassword, { mobileE164: identity });
      if (!check.ok) {
        setError(check.reason ?? "Choose a different password.");
        return;
      }
    }

    setBusy(true);
    try {
      const url = mode === "sign_in" ? "/api/auth/login" : "/api/auth/claim";
      const payload =
        mode === "sign_in"
          ? { identity, password }
          : { identity, claimCode, password: newPassword };

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { error?: string; ok?: boolean };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        return;
      }
      // A full navigation, not router.push. The client router cache can still
      // hold the earlier redirect from /home to /login, and pushing would reuse
      // it, bouncing a correctly signed in learner straight back to this screen.
      // A hard load always asks the server, which now sees the new cookie.
      //
      // The proxy sends a signed-out learner here with ?next=<path>, so they
      // return to the screen they asked for rather than always landing on Today.
      const next = new URLSearchParams(window.location.search).get("next");
      const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/home";
      window.location.assign(safeNext);
    } catch {
      setError("No connection. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell login-shell">
      <div className="login-brand">
        <LogoLockup height={72} />
      </div>

      <h1 className="login-welcome">Welcome to LevelUp</h1>

      <section className="card card-flat" style={{ marginBottom: 10 }}>
        <form onSubmit={submit}>
          <label htmlFor="identity">Mobile number or email</label>
          {/*
            The primary identity is a phone number, so the field opens a keypad.
            It switches to the email keyboard the moment an @ is typed, which is
            what stops a frontline learner being handed a keyboard with no digits.
          */}
          <input
            id="identity"
            name="identity"
            type="text"
            inputMode={identity.includes("@") ? "email" : "tel"}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="050 123 4567 or name@company.com"
            value={identity}
            onChange={(e) => setIdentity(e.target.value)}
            required
          />

          {mode === "sign_in" ? (
            <>
              <label htmlFor="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </>
          ) : (
            <>
              <label htmlFor="code">Claim code</label>
              <input
                id="code"
                name="code"
                type="text"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="ABCD2345"
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value)}
                required
              />

              <label htmlFor="new-password">Choose a password</label>
              <input
                id="new-password"
                name="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={6}
              />
              <p className="fine-print" style={{ marginTop: 6 }}>
                Six characters or a six digit PIN is enough.
              </p>
            </>
          )}

          {error ? (
            <p className="card-error" role="alert" style={{ padding: 12 }}>
              <span className="cross" aria-hidden="true">
                ✕
              </span>{" "}
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            className="btn-gradient"
            disabled={busy}
            style={{ marginTop: 16 }}
          >
            {busy ? "One moment…" : mode === "sign_in" ? "Sign in" : "Set my password"}
            <ArrowInlineIcon size={18} />
          </button>
        </form>
      </section>

      <p className="login-switch">
        {mode === "sign_in" ? (
          <>
            No password yet?{" "}
            <button
              type="button"
              onClick={() => {
                setMode("claim");
                setError(null);
              }}
            >
              Use a claim code
            </button>
          </>
        ) : (
          <>
            Already set a password?{" "}
            <button
              type="button"
              onClick={() => {
                setMode("sign_in");
                setError(null);
              }}
            >
              Back to sign in
            </button>
          </>
        )}
      </p>
    </main>
  );
}



