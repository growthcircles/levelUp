"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Admin sign-in, 3.1.
 *
 * Email, password and multi-factor. The MFA step is enforced by the server on
 * the account record rather than on this screen, so an account without an
 * enrolment is refused with an explanation rather than a silent failure.
 */
export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/admin-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { error?: string; ok?: boolean };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Those details do not match.");
        return;
      }
      router.push("/admin");
      router.refresh();
    } catch {
      setError("No connection. Check your network and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <p className="eyebrow">LevelUp admin</p>
      <h1>Operator sign in</h1>
      <p className="muted">
        Admin access needs an email, a password and multi-factor authentication.
      </p>

      <form className="card" onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        {error ? (
          <div className="card-error" style={{ padding: 12 }} role="alert">
            <p>
              <span className="cross" aria-hidden="true">
                ✕
              </span>{" "}
              {error}
            </p>
          </div>
        ) : null}

        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "One moment…" : "Sign in"}
        </button>
      </form>

      <p className="muted">
        Learners sign in with a mobile number at <a href="/login">/login</a>.
      </p>
    </main>
  );
}