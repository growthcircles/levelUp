import Link from "next/link";

import { emailConfigured } from "../../lib/email/sender.ts";
import { ArrowLeftInlineIcon, LogoLockup } from "../../components/ui/Icons.tsx";
import { ResetRequestForm } from "./ResetRequestForm.tsx";

/**
 * Forgot password.
 *
 * A server wrapper so the screen can be honest about whether email reset is
 * available. When no mail provider is configured, the form is not shown at all,
 * because a learner who submits an address and waits for a message that can never
 * arrive has been misled by the interface.
 *
 * The fallback is the documented one: a supervisor issues a new claim code.
 */
export default function ForgotPasswordPage() {
  const available = emailConfigured();

  return (
    <main className="shell login-shell">
      <div className="login-brand">
        <LogoLockup height={34} />
      </div>

      {available ? (
        <ResetRequestForm />
      ) : (
        <>
          <h1 style={{ fontSize: "var(--text-2xl)", marginBottom: 8 }}>
            Reset your password
          </h1>
          <div className="card card-flat">
            <p style={{ marginBottom: 8 }}>
              <strong>Email reset is not switched on yet.</strong>
            </p>
            <p className="muted" style={{ marginBottom: 12 }}>
              This programme has no mail provider connected, so a reset link cannot
              be sent. Ask your supervisor for a new claim code, then set a new
              password with it.
            </p>
            <p className="fine-print" style={{ marginBottom: 0 }}>
              If you sign in with a mobile number, that is the normal route anyway:
              there is no mailbox to send to.
            </p>
          </div>

          <Link className="btn-gradient" href="/login" style={{ marginTop: 12 }}>
            Back to sign in <ArrowLeftInlineIcon size={18} />
          </Link>

          <p className="fine-print" style={{ marginTop: 14 }}>
            <Link href="/login">First time here? Use your claim code</Link>
          </p>
        </>
      )}
    </main>
  );
}