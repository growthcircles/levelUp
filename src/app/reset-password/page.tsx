"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { ArrowLeftInlineIcon, ArrowInlineIcon, LogoLockup, TickCircleIcon } from "../../components/ui/Icons.tsx";

/**
 * Choose a new password.
 *
 * The token arrives in the URL, so the screen does not ask who the person is. It
 * asks only for the new password, twice, because a typo here locks someone out
 * until a supervisor steps in.
 */
function ResetForm() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        return;
      }
      setDone(true);
    } catch {
      setError("No connection. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <main className="shell login-shell">
        <div className="login-brand">
          <LogoLockup height={34} />
        </div>
        <h1 style={{ fontSize: "var(--text-2xl)" }}>Link not usable</h1>
        <p className="muted">
          This page needs the link from your reset email. Open that link again, or
          ask your supervisor for a new one.
        </p>
        <Link className="btn-gradient" href="/login">
          Back to sign in <ArrowLeftInlineIcon size={18} />
        </Link>
      </main>
    );
  }

  if (done) {
    return (
      <main className="shell login-shell">
        <div className="login-brand">
          <LogoLockup height={34} />
        </div>
        <div className="verdict" style={{ marginTop: 10 }}>
          <span className="verdict-icon verdict-right">
            <TickCircleIcon size={20} />
          </span>
          <strong>Password changed</strong>
        </div>
        <p className="muted">
          Use your new password to sign in. This link will not work again.
        </p>
        <Link className="btn-gradient" href="/login">
          Go to sign in <ArrowInlineIcon size={18} />
        </Link>
      </main>
    );
  }

  return (
    <main className="shell login-shell">
      <div className="login-brand">
        <LogoLockup height={34} />
      </div>

      <h1 style={{ fontSize: "var(--text-2xl)", marginBottom: 8 }}>
        Choose a new password
      </h1>
      <p className="muted" style={{ marginBottom: 16 }}>
        This link works once. Pick something you will remember, at least six
        characters.
      </p>

      <section className="card card-flat">
        <form onSubmit={submit}>
          <label htmlFor="password">New password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
          />

          <label htmlFor="confirm">Type it again</label>
          <input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            minLength={6}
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
            {busy ? "Saving…" : "Save and continue"}
            <ArrowInlineIcon size={18} />
          </button>
        </form>
      </section>

      <p className="fine-print">
        <Link href="/login">Back to sign in</Link>
      </p>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}