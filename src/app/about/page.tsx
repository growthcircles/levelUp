import Link from "next/link";

import {
  ArrowRightIcon,
  BoltIcon,
  ClipboardIcon,
  LogoLockup,
  TickIcon,
} from "../../components/ui/Icons.tsx";

/**
 * What the product claims.
 *
 * Not the entry point: the root route goes straight to the app. This page is for
 * anyone who needs the one paragraph explanation, such as a supervisor asking
 * what their team is using.
 */
export default function Page() {
  return (
    <main className="shell" style={{ paddingTop: 40 }}>
      <div style={{ marginBottom: 30 }}>
        <LogoLockup height={52} />
      </div>

      <h1 style={{ fontSize: "var(--text-3xl)", maxWidth: "22ch" }}>
        Daily reinforcement, then evidence it landed
      </h1>
      <p className="lede muted" style={{ maxWidth: "46ch", marginBottom: 28 }}>
        A learner answers a short DailyChallenge each working day. A mission turns that
        knowledge into something done. The operator sees what stuck and what did
        not.
      </p>

      <section className="card card-accent">
        <p className="eyebrow">
          <BoltIcon size={13} /> For learners
        </p>
        <h2>Four minutes a day</h2>
        <p className="muted">
          Eight questions, mobile number and password. You say how sure you are
          before each answer.
        </p>
        <div className="btn-row">
          <Link className="btn btn-primary" href="/login">
            Sign in
            <ArrowRightIcon size={16} />
          </Link>
        </div>
      </section>

      <section className="card">
        <p className="eyebrow">
          <ClipboardIcon size={13} /> For the operator
        </p>
        <h2>Portfolio and evidence</h2>
        <p className="muted">
          Organisations, programmes, the review queue and client reports. Needs
          email, password and multi-factor authentication.
        </p>
        <Link className="btn btn-secondary" href="/operator">
          Operator sign in
          <ArrowRightIcon size={16} />
        </Link>
      </section>

      <div className="divider" />

      <ul className="list">
        <li>
          <span className="list-icon">
            <TickIcon size={18} />
          </span>
          <span>
            <strong>No single score</strong>
            <br />
            <span className="muted">
              First-attempt accuracy is the headline, with the sample size beside
              every figure.
            </span>
          </span>
        </li>
        <li>
          <span className="list-icon">
            <TickIcon size={18} />
          </span>
          <span>
            <strong>Evidence a person checked</strong>
            <br />
            <span className="muted">
              Missions ask for proof. A reviewer accepts it, or it is confirmed at
              the deadline and labelled as auto accepted.
            </span>
          </span>
        </li>
      </ul>

      <p className="muted" style={{ marginTop: 18 }}>
        Phase 1 does not measure on-the-job application beyond that evidence.
        There is no link to sales outcomes, and we say so on every report.
      </p>
    </main>
  );
}

