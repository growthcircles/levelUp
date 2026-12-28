import { LogoLockup } from "../ui/Icons.tsx";

/**
 * The state shown while a screen is fetching, AC-106.
 *
 * A skeleton rather than a spinner: it tells the learner what shape the screen
 * will be, so the layout does not jump when the data lands. Every screen gets one,
 * because a bare panel while waiting reads as a broken app.
 *
 * The label is announced, so a screen reader user knows the wait is expected and
 * not a failure.
 */
export function ScreenLoading({ label = "Loading" }: { label?: string }) {
  return (
    <main className="shell login-shell" aria-busy="true">
      <div className="login-brand">
        <LogoLockup height={32} />
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {label}
      </p>

      <div className="skeleton-stack" aria-hidden="true">
        <span className="skeleton skeleton-title" />
        <span className="skeleton skeleton-line" />
        <span className="skeleton skeleton-card" />
        <span className="skeleton skeleton-line short" />
        <span className="skeleton skeleton-card tall" />
      </div>

      <p className="muted" style={{ marginTop: 14 }}>
        One moment.
      </p>
    </main>
  );
}