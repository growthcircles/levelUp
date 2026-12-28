import { redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../lib/auth/session.ts";
import { loadClosedState } from "../../lib/services/learner-closed.ts";
import { learnerHeaderProps } from "../../lib/auth/header-props.ts";
import { AppHeader } from "../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../components/learner/BottomNav.tsx";
import { CalendarIcon, ClockIcon } from "../../components/ui/Icons.tsx";

/** "2 February 2027" reads better than 2027-02-02 on a phone. */
function longDate(value: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(value);
}

/**
 * Closed, 5.1.3 and 8.8.6.
 *
 * Window dates, the next cohort start date if there is one, and nothing else.
 * 1.5.9 forbids showing results here, so there is no score, no streak and no
 * progress bar: a learner whose programme has ended is told when it ran and when
 * the next one starts, and nothing about how they did.
 *
 * Reached automatically from Home when the learner is outside every window. A
 * learner who is inside a window, or who has no enrolment at all, is sent away.
 */
export default async function ClosedPage() {
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const today = localDateIn(learner.timezone);
  const closed = await loadClosedState(learner.learnerId, today);
  if (!closed) redirect("/home");

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <p className="eyebrow">Programme ended</p>

        <h1 style={{ fontSize: 28, lineHeight: 1.2, marginBottom: 12 }}>
          {closed.contractClosed
            ? "This programme is closed"
            : "This programme has finished"}
        </h1>

        {closed.windowStart && closed.windowEnd ? (
          <section className="card card-flat">
            <div className="card-head-icon">
              <h2>Your programme ran</h2>
              <span className="head-icon">
                <CalendarIcon size={24} />
              </span>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>
              From {longDate(closed.windowStart)} to {longDate(closed.windowEnd)}.
            </p>
          </section>
        ) : null}

        {closed.nextCohortStart ? (
          <section className="card card-flat">
            <div className="card-head-icon">
              <h2>Your next programme</h2>
              <span className="head-icon">
                <ClockIcon size={24} />
              </span>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>
              Starts on {longDate(closed.nextCohortStart)}. It appears here on that
              day.
            </p>
          </section>
        ) : (
          <p className="muted">
            No further programme is booked for you yet. If another one is arranged,
            its dates will appear here.
          </p>
        )}
      </main>
      <BottomNav current="home" />
    </>
  );
}