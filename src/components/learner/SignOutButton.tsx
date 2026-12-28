"use client";

import { useState } from "react";

import { CrossIcon } from "../ui/Icons.tsx";

/**
 * Sign out.
 *
 * One tap, no confirmation (AC-117). Two presentations: a quiet text link for a
 * header, and the outlined pill the profile mockup uses.
 *
 * The wording "Log out" is kept because it is what learners
 * understand, but the phone is never shared (decision D-01), so the label now
 * reads as a plain action.
 */
export function SignOutButton({
  variant = "link",
}: {
  variant?: "link" | "block" | "outline";
}) {
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Even if the call fails, leave the app. A learner asking to sign out must
      // not be stuck on a screen showing data they no longer want to show.
    } finally {
      // A full load, so no cached authenticated page can survive the sign out.
      // Deliberately a full document load. Next's client router cache can hold a
      // payload rendered before the cookie changed, which is how a correct sign
      // in ended up bouncing back to the form. A hard load always asks the
      // server, which now sees the new session. The lint rule below assumes the
      // ordinary case and is wrong here.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    }
  }

  if (variant === "outline") {
    return (
      <button
        type="button"
        className="btn-outline-pill"
        onClick={() => void signOut()}
        disabled={busy}
      >
        <CrossIcon size={17} />
        {busy ? "Signing out…" : "Log out"}
      </button>
    );
  }

  if (variant === "block") {
    return (
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => void signOut()}
        disabled={busy}
      >
        <CrossIcon size={16} />
        {busy ? "Signing out…" : "Log out"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void signOut()}
      disabled={busy}
      className="signout-link"
    >
      {busy ? "Signing out…" : "Log out"}
    </button>
  );
}


