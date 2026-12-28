import Link from "next/link";

import { currentAdmin } from "../../../lib/auth/admin.ts";
import { isAllowed } from "../../../lib/domain/permissions.ts";
import { lintProgramme, type LintQuestion } from "../../../lib/domain/linter.ts";
import { createServiceClient } from "../../../lib/supabase/service.ts";

interface ProgrammeRow {
  id: string;
  name: string;
  status: string;
  DailyChallenge_size: number;
  length_days: number;
  visibility: string;
  version: number;
  topics: Array<{ id: string; name: string }>;
  questions: Array<{
    id: string;
    topic_id: string;
    stem: string;
    options: unknown;
    correct_index: number;
    explanation: string;
    teach_first: boolean;
    difficulty: number;
    status: string;
  }>;
  missions: Array<{
    id: string;
    topic_id: string;
    title: string;
    brief: string;
    done_criteria: string;
    evidence_type: string | null;
    window_hours: number;
    suggested_minutes: number | null;
  }>;
}

/**
 * Programme list with the publish gate.
 *
 * The linter runs here rather than only at publish time, so an author sees what
 * would block the programme while they are still working on it (3.5).
 */
export default async function ProgrammesPage() {
  const admin = await currentAdmin();
  if (!admin) return null;

  const canEdit = isAllowed(
    { role: admin.role, grantedOrgIds: admin.grantedOrgIds },
    "edit_programme",
    { orgId: admin.grantedOrgIds[0] },
  );

  if (!canEdit) {
    return (
      <main className="shell">
        <p className="eyebrow">Programmes</p>
        <h1>No content access</h1>
        <p className="muted">
          Your role does not include authoring. A reviewer checks evidence, and
          an author needs an organisation granted to them.
        </p>
      </main>
    );
  }

  const service = createServiceClient();
  const { data, error } = await service
    .from("programmes")
    .select(
      `id, name, status, DailyChallenge_size, length_days, visibility, version,
       topics(id, name),
       questions(id, topic_id, stem, options, correct_index, explanation, teach_first, difficulty, status),
       missions(id, topic_id, title, brief, done_criteria, evidence_type, window_hours, suggested_minutes)`,
    )
    .order("name", { ascending: true });

  if (error) {
    return (
      <main className="shell">
        <p className="eyebrow">Programmes</p>
        <h1>Could not load programmes</h1>
        <p className="muted">{error.message}</p>
      </main>
    );
  }

  const programmes = (data ?? []) as unknown as ProgrammeRow[];

  return (
    <main className="shell">
      <p className="eyebrow">Content</p>
      <h1>Programmes</h1>
      <p className="muted">
        A programme cannot be published while the linter reports an error, and
        not by the person who last edited it where another admin exists (3.2.1).
      </p>

      {programmes.length === 0 ? (
        <section className="card">
          <h2>No programmes yet</h2>
        </section>
      ) : (
        programmes.map((p) => {
          const published = p.questions.filter((q) => q.status === "published");
          const questions: LintQuestion[] = p.questions.map((q) => ({
            id: q.id,
            topicId: q.topic_id,
            stem: q.stem,
            options: Array.isArray(q.options) ? (q.options as string[]) : [],
            correctIndex: q.correct_index,
            explanation: q.explanation,
            teachFirst: q.teach_first,
            difficulty: (q.difficulty === 1 || q.difficulty === 3 ? q.difficulty : 2),
          }));

          const result = lintProgramme({
            id: p.id,
            DailyChallengeSize: p.DailyChallenge_size,
            lengthDays: p.length_days,
            topics: p.topics,
            questions,
            missions: p.missions.map((m) => ({
              id: m.id,
              topicId: m.topic_id,
              title: m.title,
              brief: m.brief,
              doneCriteria: m.done_criteria,
              evidenceType: m.evidence_type,
              windowHours: m.window_hours,
              suggestedMinutes: m.suggested_minutes,
            })),
          });

          return (
            <section className="card" key={p.id}>
              <h2>{p.name}</h2>
              <p className="muted">
                {p.status}, version {p.version}, {p.visibility}. DailyChallenge of{" "}
                {p.DailyChallenge_size} over {p.length_days} working days.{" "}
                {published.length} of {p.questions.length} questions published,{" "}
                {p.topics.length} topics, {p.missions.length} missions.
              </p>

              {result.ok ? (
                <p>
                  <span className="tick" aria-hidden="true">
                    ✓
                  </span>{" "}
                  Linter passes. Ready to publish.
                </p>
              ) : (
                <div className="card-error" style={{ padding: 12 }}>
                  <p>
                    <span className="cross" aria-hidden="true">
                      ✕
                    </span>{" "}
                    <strong>
                      {result.errors.length} error
                      {result.errors.length === 1 ? "" : "s"} block publishing
                    </strong>
                  </p>
                  <ul className="list">
                    {result.errors.slice(0, 8).map((e) => (
                      <li key={`${e.code}-${e.questionId ?? e.missionId ?? ""}`}>
                        <span className="muted">{e.message}</span>
                      </li>
                    ))}
                  </ul>
                  {result.errors.length > 8 ? (
                    <p className="muted">
                      and {result.errors.length - 8} more.
                    </p>
                  ) : null}
                </div>
              )}

              {result.warnings.length > 0 ? (
                <p className="muted">
                  {result.warnings.length} warning
                  {result.warnings.length === 1 ? "" : "s"}: mostly wording and
                  distractor quality. These do not block publishing but are worth
                  reading.
                </p>
              ) : null}

              <Link className="btn btn-primary" href={`/admin/programmes/${p.id}`}>
                Open
              </Link>
            </section>
          );
        })
      )}
    </main>
  );
}
// Admin screens read the session, so they are never prerendered.
export const dynamic = "force-dynamic";


