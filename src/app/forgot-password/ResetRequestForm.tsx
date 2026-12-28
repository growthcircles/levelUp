"use client";

import Link from "next/link";
import { useState } from "react";

import { ArrowInlineIcon, ArrowLeftInlineIcon, TickCircleIcon } from "../../components/ui/Icons.tsx";

/**
 * Forgot password.
 *
 * Asks only for the email address. The response is the same whether or not the
 * address is registered, so this screen cannot be used to find out who is on a
 * roster (AC-03).
 *
 * Frontline learners have no mailbox. They are told plainly to ask their
 * supervisor, rather than being left to submit an address that nothing will be
 * sent to.
 */
export function ResetRequestForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        setError("Something went wrong. Please try again.");
        return;
      }
      setSent(true);
    } catch {
      setError("No connection. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {sent ? (
        <>
          <div className="verdict" style={{ marginTop: 10 }}>
            <span className="verdict-icon verdict-right">
              <TickCircleIcon size={20} />
            </span>
            <strong>Check your email</strong>
          </div>
          <p className="muted">
            If that address is on a programme, a reset link is on its way. The link
            works once and expires in fifteen minutes.
          </p>
          <p className="fine-print">
            Nothing arrived? Check the junk folder, then ask your supervisor for a
            new claim code.
          </p>
          <Link className="btn-gradient" href="/login">
            Back to sign in <ArrowLeftInlineIcon size={18} />
          </Link>
        </>
      ) : (
        <>
          <h1 style={{ fontSize: "var(--text-2xl)", marginBottom: 8 }}>
            Reset your password
          </h1>
          <p className="muted" style={{ marginBottom: 16 }}>
            Enter the email address on your account. We send a link to choose a new
            password.
          </p>

          <section className="card card-flat">
            <form onSubmit={submit}>
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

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
                {busy ? "Sending…" : "Send the link"}
                <ArrowInlineIcon size={18} />
              </button>
            </form>
          </section>

          <p className="fine-print">
            Signing in with a mobile number? There is no mailbox to send to, so ask
            your supervisor for a new claim code instead.
          </p>

          <p className="fine-print">
            <Link href="/login">Back to sign in</Link>
          </p>
        </>
      )}
    </>
  );
}


