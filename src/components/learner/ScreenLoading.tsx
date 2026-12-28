import { LogoLockup } from "../ui/Icons.tsx";

/**
 * The state shown while a screen is fetching, AC-106.
 *
 * A skeleton rather than a spinner: it tells the learner what shape the screen
 * will be, so the layout does not jump when the data lands. Every screen gets one,
 * because a bare panel while waiting reads as a broken app.
 *
 * The header row mirrors the real AppHeader exactly — logo LEFT, same padding —
 * so the brand never shifts position when the page finishes loading (owner
 * review, Dec 2026: a centred-then-left logo read as a glitch).
 *
 * The label is announced, so a screen reader user knows the wait is expected and
 * not a failure.
 */
export function ScreenLoading({ label = "Loading" }: { label?: string }) {
  return (
    <>
      <header className="appbar" aria-busy="true">
        <div className="appbar3">
          <div className="appbar3-left">
            <span className="appbar-logo">
              <LogoLockup height={32} />
            </span>
          </div>
        </div>
      </header>

      <main className="shell">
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
    </>
  );
}