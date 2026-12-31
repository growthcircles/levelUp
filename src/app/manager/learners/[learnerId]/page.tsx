import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadLearnerDrilldown } from "../../../../lib/services/team-dashboard.ts";
import { isDemoInstance } from "../../../../lib/config/instance.ts";

function fmtPercent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

/** Accuracy tone: teal (good) → orange (mid) → red (low). */
function accuracyTone(value: number | null): "good" | "mid" | "low" | "none" {
  if (value === null) return "none";
  if (value >= 80) return "good";
  if (value >= 60) return "mid";
  return "low";
}

function accuracyClass(value: number | null): string {
  return `manager-acc is-${accuracyTone(value)}`;
}

function barToneClass(value: number | null): string {
  return `manager-bar-fill manager-tone-${accuracyTone(value)}`;
}

function hueStyle(hue: number): CSSProperties {
  return { "--tile-hue": String(hue) } as unknown as CSSProperties;
}

/**
 * Learner drill-down: one team member's progress, programme by programme,
 * with pre/post assessment scores, topics weakest first and the questions
 * they got wrong most often.
 */
export default async function ManagerLearnerPage({
  params,
}: {
  params: Promise<{ learnerId: string }>;
}) {
  const { learnerId } = await params;
  // Demo-only: the layout shows the locked message on any other deployment.
  if (!isDemoInstance()) return null;
  const data = await loadLearnerDrilldown(learnerId);
  if (!data) notFound();

  return (
    <main className="manager-shell">
      <Link className="manager-back" href="/manager">
        ← Team dashboard
      </Link>
      <p className="eyebrow">Learner drill-down</p>
      <h1>{data.learner.displayName ?? data.learner.fullName}</h1>
      {data.learner.displayName ? (
        <p className="muted" style={{ marginBottom: 18 }}>
          {data.learner.fullName}
        </p>
      ) : null}

      {data.programmes.length === 0 ? (
        <section className="card">
          <h2>No active programmes</h2>
          <p className="muted" style={{ marginBottom: 0 }}>
            This learner is not enrolled on any programme right now.
          </p>
        </section>
      ) : (
        data.programmes.map((pr) => (
          <section
            className="card manager-programme"
            key={pr.programmeId}
            style={{ ...hueStyle(pr.hue), marginBottom: 14 }}
          >
            <p className="eyebrow">Programme</p>
            <h2>{pr.programmeName}</h2>

            <div className="stat-row" style={{ margin: "10px 0 6px" }}>
              <div className="stat manager-stat is-purple">
                <span className="stat-value">{fmtPercent(pr.masteryPercent)}</span>
                <span className="stat-label">Mastery</span>
              </div>
              <div className="stat manager-stat is-orange">
                <span className="stat-value">{fmtPercent(pr.accuracyPercent)}</span>
                <span className="stat-label">Accuracy</span>
              </div>
              <div className="stat manager-stat is-teal">
                <span className="stat-value">
                  {pr.masteredQuestions}/{pr.totalQuestions}
                </span>
                <span className="stat-label">Questions mastered</span>
              </div>
              <div className="stat manager-stat is-blue">
                <span className="stat-value">{pr.dailyChallengesCompleted}</span>
                <span className="stat-label">Days done</span>
              </div>
            </div>

            <div className="manager-kv">
              <span>
                Pre assessment{" "}
                <strong>
                  {pr.pre ? `${pr.pre.score}/${pr.pre.total ?? "?"}` : "—"}
                </strong>
              </span>
              <span>
                Post assessment{" "}
                <strong>
                  {pr.post ? `${pr.post.score}/${pr.post.total ?? "?"}` : "—"}
                </strong>
              </span>
              {pr.pre && pr.post ? (
                <span>
                  Gain{" "}
                  <strong>
                    {pr.post.score - pr.pre.score > 0 ? "+" : ""}
                    {pr.post.score - pr.pre.score}
                  </strong>
                </span>
              ) : null}
              <span>
                TRY done{" "}
                <strong>
                  {pr.tryDone}/{pr.tryTotal}
                </strong>
              </span>
              <span>
                SHOW done{" "}
                <strong>
                  {pr.showDone}/{pr.showTotal}
                </strong>
              </span>
              <span>
                Last active <strong>{pr.lastActiveOn ?? "—"}</strong>
              </span>
            </div>

            <h3
              style={{
                fontSize: "var(--text-sm)",
                marginTop: 14,
                marginBottom: 4,
              }}
            >
              Topics — weakest first
            </h3>
            {pr.topics.length === 0 ? (
              <p className="manager-empty">No topics with questions yet.</p>
            ) : (
              pr.topics.map((t) => (
                <div className="manager-topic" key={t.areaId}>
                  <div
                    className="manager-kv"
                    style={{ margin: 0, justifyContent: "space-between" }}
                  >
                    <span>
                      <strong style={{ color: "var(--navy)" }}>{t.areaName}</strong>
                    </span>
                    <span className="manager-diff-meta">
                      <span className={accuracyClass(t.accuracyPercent)}>
                        {t.accuracyPercent === null
                          ? "No answers"
                          : `${t.accuracyPercent}%`}
                      </span>{" "}
                      · mastered {t.mastered}/{t.totalQuestions}
                    </span>
                  </div>
                  <div className="manager-bar-track" aria-hidden="true">
                    <div
                      className={barToneClass(t.accuracyPercent)}
                      style={{ width: `${t.accuracyPercent ?? 0}%` }}
                    />
                  </div>
                </div>
              ))
            )}

            {pr.difficultQuestions.length > 0 ? (
              <>
                <h3
                  style={{
                    fontSize: "var(--text-sm)",
                    marginTop: 14,
                    marginBottom: 4,
                  }}
                >
                  Questions to revisit
                </h3>
                <ul className="manager-diff">
                  {pr.difficultQuestions.map((q) => (
                    <li key={q.questionId}>
                      <span>{q.stem}</span>
                      <span className="manager-diff-meta">
                        <span className={accuracyClass(q.accuracyPercent)}>
                          {q.accuracyPercent}%
                        </span>{" "}
                        · {q.attempts} answer
                        {q.attempts === 1 ? "" : "s"}
                        {q.certainWrong > 0
                          ? ` · ${q.certainWrong} sure & wrong`
                          : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="manager-empty">
                Questions to revisit: no answers recorded yet.
              </p>
            )}
          </section>
        ))
      )}
    </main>
  );
}
