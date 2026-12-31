import type { CSSProperties } from "react";
import Link from "next/link";

import { loadTeamDashboard } from "../../lib/services/team-dashboard.ts";
import type { LearnerRow, ProgrammeSummary } from "../../lib/domain/team-dashboard.ts";
import { isDemoInstance } from "../../lib/config/instance.ts";
import { courseUseCaseHue } from "../../lib/content/course-badge.ts";

function fmtPercent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

function fmtGain(value: number | null): string {
  if (value === null) return "—";
  return `${value > 0 ? "+" : ""}${value}`;
}

function fmtScore(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** Accuracy tone: teal (good) → orange (mid) → red (low). */
function accuracyClass(value: number | null): string {
  if (value === null) return "manager-acc is-none";
  if (value >= 80) return "manager-acc is-good";
  if (value >= 60) return "manager-acc is-mid";
  return "manager-acc is-low";
}

function hueStyle(hue: number): CSSProperties {
  return { "--tile-hue": String(hue) } as unknown as CSSProperties;
}

function programmeAssessment(p: ProgrammeSummary): string {
  if (!p.pre && !p.post) return "No pre/post assessment attempts yet.";
  const total = p.assessmentTotal ? `/${p.assessmentTotal}` : "";
  const pre = p.pre ? `${fmtScore(p.pre.average)}${total} (${p.pre.count})` : "—";
  const post = p.post ? `${fmtScore(p.post.average)}${total} (${p.post.count})` : "—";
  const gain = p.gain !== null ? ` · gain ${fmtGain(p.gain)}` : "";
  return `Pre ${pre} → Post ${post}${gain}`;
}

function learnerAssessment(l: LearnerRow): string {
  const row = l.programmes.find(
    (p) => p.preScore !== null || p.postScore !== null,
  );
  if (!row) return "—";
  const total = row.assessmentTotal ? `/${row.assessmentTotal}` : "";
  return `${row.preScore ?? "–"} → ${row.postScore ?? "–"}${total}`;
}

/**
 * Manager dashboard: team progress across programmes, areas of difficulty,
 * pre/post assessment scores and a learner list that drills down.
 *
 * Standalone webpage (its own layout, no learner or admin sign-in). Learning
 * data only — points, level and streak are not shown.
 */
export default async function ManagerDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ programme?: string }>;
}) {
  const { programme } = await searchParams;
  // Demo-only: the layout shows the locked message on any other deployment.
  if (!isDemoInstance()) return null;
  const data = await loadTeamDashboard(programme ?? null);
  const { totals } = data;
  const hueByProgramme = new Map(
    data.programmes.map((p) => [p.programmeId, p.hue]),
  );

  return (
    <main className="manager-shell">
      <p className="eyebrow">Team progress</p>
      <h1>Manager dashboard</h1>
      <p className="muted" style={{ marginBottom: 18 }}>
        {data.orgName ? `${data.orgName} · ` : ""}
        {totals.learners} learner{totals.learners === 1 ? "" : "s"} across{" "}
        {totals.programmes} programme{totals.programmes === 1 ? "" : "s"}.
      </p>

      <section className="stat-row" style={{ marginBottom: 18 }}>
        <div className="stat manager-stat is-teal">
          <span className="stat-value">{totals.learners}</span>
          <span className="stat-label">Learners</span>
        </div>
        <div className="stat manager-stat is-orange">
          <span className="stat-value">{totals.activeLearners}</span>
          <span className="stat-label">Active</span>
        </div>
        <div className="stat manager-stat is-purple">
          <span className="stat-value">{fmtPercent(totals.masteryPercent)}</span>
          <span className="stat-label">Avg mastery</span>
        </div>
        <div className="stat manager-stat is-blue">
          <span className="stat-value">{fmtGain(totals.assessmentGain)}</span>
          <span className="stat-label">Assessment gain</span>
        </div>
      </section>

      <nav className="manager-filters" aria-label="Filter by programme">
        <Link
          className={!programme ? "manager-chip is-active" : "manager-chip"}
          href="/manager"
        >
          All programmes
        </Link>
        {data.allProgrammes.map((p) => (
          <Link
            key={p.id}
            className={programme === p.id ? "manager-chip is-active" : "manager-chip"}
            href={`/manager?programme=${encodeURIComponent(p.id)}`}
          >
            <span
              className="manager-dot"
              aria-hidden="true"
              style={hueStyle(
                courseUseCaseHue({ programmeName: p.name, mode: p.mode }),
              )}
            />
            {p.name}
          </Link>
        ))}
      </nav>

      {data.programmes.length === 0 ? (
        <section className="card">
          <h2>No programme activity yet</h2>
          <p className="muted">
            Once learners are enrolled on a programme, its progress appears here.
          </p>
        </section>
      ) : (
        <div className="manager-grid">
          {data.programmes.map((p) => (
            <section
              className="card manager-programme"
              key={p.programmeId}
              style={hueStyle(p.hue)}
            >
              <p className="eyebrow">Programme</p>
              <h2>{p.programmeName}</h2>
              <div className="manager-kv">
                <span>
                  <strong>{p.learners}</strong> learners
                </span>
                <span>
                  <strong>{p.activeLearners}</strong> active
                </span>
                <span>
                  <strong>{fmtPercent(p.masteryPercent)}</strong> mastery
                </span>
                <span>
                  <strong>{fmtPercent(p.accuracyPercent)}</strong> accuracy
                </span>
              </div>
              <div className="manager-bar-track" aria-hidden="true">
                <div
                  className="manager-bar-fill"
                  style={{ width: `${p.masteryPercent ?? 0}%` }}
                />
              </div>
              <p className="manager-empty" style={{ marginTop: 8 }}>
                {programmeAssessment(p)}
              </p>

              {p.difficulties.length === 0 ? (
                <p className="manager-empty">
                  Areas of difficulty: no question attempts yet.
                </p>
              ) : (
                <>
                  <h3
                    style={{
                      fontSize: "var(--text-sm)",
                      marginTop: 12,
                      marginBottom: 2,
                    }}
                  >
                    Areas of difficulty
                  </h3>
                  <ul className="manager-diff">
                    {p.difficulties.map((d) => (
                      <li key={d.areaId}>
                        <span>{d.areaName}</span>
                        <span className="manager-diff-meta">
                          <span className={accuracyClass(d.accuracyPercent)}>
                            {d.accuracyPercent}%
                          </span>{" "}
                          · {d.attempts} answer
                          {d.attempts === 1 ? "" : "s"}
                          {d.certainWrong > 0
                            ? ` · ${d.certainWrong} sure & wrong`
                            : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <p style={{ marginTop: 14, marginBottom: 0 }}>
                <Link
                  className="btn btn-secondary"
                  href={`/manager?programme=${encodeURIComponent(p.programmeId)}`}
                >
                  View learners
                </Link>
              </p>
            </section>
          ))}
        </div>
      )}

      <section className="card" style={{ marginTop: 14 }}>
        <h2>Learners</h2>
        {data.learners.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            No learners in this view.
          </p>
        ) : (
          <div className="manager-scroll">
            <table className="manager-table">
              <thead>
                <tr>
                  <th>Learner</th>
                  <th>Programmes</th>
                  <th>Mastery</th>
                  <th>Pre → Post</th>
                  <th>Last active</th>
                </tr>
              </thead>
              <tbody>
                {data.learners.map((l) => (
                  <tr key={l.learnerId}>
                    <td>
                      <Link href={`/manager/learners/${l.learnerId}`}>
                        {l.displayName ?? l.fullName}
                      </Link>
                    </td>
                    <td>
                      {l.programmes.map((p) => (
                        <span
                          className="manager-tag"
                          key={p.programmeId}
                          style={hueStyle(hueByProgramme.get(p.programmeId) ?? 181)}
                        >
                          {p.programmeName}
                        </span>
                      ))}
                    </td>
                    <td>{fmtPercent(l.masteryPercent)}</td>
                    <td>{learnerAssessment(l)}</td>
                    <td>{l.lastActiveOn ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="muted" style={{ marginTop: 14 }}>
        Learning progress only — points, level and streak are not shown in manager
        reports.
      </p>
    </main>
  );
}
