import Link from "next/link";
import { redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../lib/auth/session.ts";
import { loadLearnerHome } from "../../lib/services/learner-home.ts";
import { listLearnerCourses } from "../../lib/services/learner-courses.ts";
import { learnerHeaderProps } from "../../lib/auth/header-props.ts";
import { AppHeader } from "../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../components/learner/BottomNav.tsx";
import { MissionScreen } from "../../components/learner/MissionScreen.tsx";
import { dueLabel } from "../../components/learner/TodayView.tsx";
import { ArrowInlineIcon, ClipboardIcon } from "../../components/ui/Icons.tsx";

/**
 * Mission screen, 5.1.13 and 5.1.14.
 *
 * With a course param this is that course's mission. Arriving at /missions
 * directly lists every mission that is due across the learner's courses, so
 * they can pick one without first opening each course.
 */
export default async function MissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const { course } = await searchParams;
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const today = localDateIn(learner.timezone);

  if (course) {
    const home = await loadLearnerHome(learner.learnerId, today, undefined, course);
    return (
      <>
        <AppHeader {...learnerHeaderProps(learner, home)} />
        <MissionScreen courseId={course} />
        <BottomNav current="missions" courseId={course} />
      </>
    );
  }

  const courses = await listLearnerCourses(learner.learnerId, today);
  const due = (courses?.courses ?? []).filter((c) => c.openMission);
  const now = new Date();

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <h1 style={{ fontSize: "var(--text-3xl)", margin: "4px 0 6px" }}>
          Missions
        </h1>
        <p className="muted" style={{ marginBottom: 18 }}>
          These missions are due on your courses. Tap one to open it.
        </p>

        {due.length === 0 ? (
          <section className="card card-flat">
            <p className="muted" style={{ marginBottom: 0 }}>
              No missions are due right now.
            </p>
          </section>
        ) : (
          due.map((c) => (
            <Link
              key={c.programmeId}
              href={`/missions?course=${c.programmeId}`}
              className="tile-card"
              style={{ flexDirection: "column", alignItems: "flex-start", gap: 4 }}
            >
              <span className="tile-label eyebrow-icon">
                <ClipboardIcon size={12} /> {c.programmeName.toUpperCase()}
              </span>
              <strong style={{ fontSize: "var(--text-lg)", color: "var(--navy)" }}>
                {c.openMission?.title}
              </strong>
              <span className="muted" style={{ textTransform: "capitalize" }}>
                {c.openMission ? dueLabel(c.openMission.dueAt, now, learner.timezone) : ""}
              </span>
              <span className="tile-arrow" style={{ alignSelf: "flex-end" }}>
                <ArrowInlineIcon size={18} />
              </span>
            </Link>
          ))
        )}
      </main>
      <BottomNav current="missions" />
    </>
  );
}
