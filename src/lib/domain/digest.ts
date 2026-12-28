/**
 * Client digest, 03-design-document.md 6.11.
 *
 * This is the only thing most clients ever read, so the rules are strict:
 *
 *  - first-attempt accuracy is the headline, with all-attempt and confident
 *    accuracy beside it and the difference labelled (AC-82)
 *  - every figure carries its sample size (6.11 step 3)
 *  - the limitations block appears in the stated words, always (AC-68)
 *  - no learner is ever named (AC-68, 6.11 step 5)
 *
 * The input type carries aggregates only. There is deliberately no field that
 * could hold a learner identifier, so a name cannot leak through this module.
 */

import { LIMITATIONS_BLOCK, type Proportion } from "./metrics.ts";

export interface DigestGap {
  topicName: string;
  /** Accuracy on that topic, 0 to 1. */
  accuracy: number;
  /** Attempts behind the figure. */
  n: number;
}

/**
 * One topic, with coverage and mastery side by side (AC-110).
 *
 * Reporting mastery alone lets a reader infer whole-topic command from a handful
 * of items, and reporting coverage alone says nothing about how well they stuck.
 * Both are always shown for the same topic.
 */
export interface DigestTopic {
  topicName: string;
  /** How much of the topic has been seen, 0 to 1. */
  coverage: number;
  /** How much of it is mastered, 0 to 1. */
  mastery: number;
  /** Items in the topic, the denominator for both figures. */
  items: number;
}

/** Knowledge gain for a standalone cohort, 5.1.5 and AC-67. */
export interface DigestKnowledgeGain {
  /** End accuracy minus baseline accuracy, or null when withheld. */
  gain: number | null;
  /** Items present in both the baseline and the end re-test. */
  matched: number;
  baselineAccuracy: number | null;
  endAccuracy: number | null;
  withheld: boolean;
  /** Why a change on a repeated test is not proof of durable learning. */
  limitation: string;
}

export interface DigestInput {
  organisationName: string;
  programmeName: string;
  periodStart: Date;
  periodEnd: Date;
  enrolled: number;
  claimed: number;
  active: number;
  completion: Proportion;
  medianBurstSeconds: number | null;
  medianBurstSample: number;
  firstAttemptAccuracy: Proportion;
  allAttemptAccuracy: Proportion;
  confidentAccuracy: Proportion;
  calibration: Proportion;
  retention: Proportion;
  /** The probe gap the retention figure was measured at, in days. */
  retentionGapDays: number;
  reapplication: Proportion;
  reviewCoverage: Proportion;
  evidenceLevelLabel: string;
  reviewerHours: number;
  gaps: DigestGap[];
  /** Present for a standalone cohort only, per 5.1.5. */
  knowledgeGain?: DigestKnowledgeGain;
  /** Topic coverage beside mastery, per AC-110. */
  topics?: DigestTopic[];
}

export interface DigestFigure {
  label: string;
  /** Rendered value, or null when withheld. */
  display: string | null;
  /** Sample size, always present so a reader can judge the figure. */
  sample: string;
  note?: string;
  withheld?: boolean;
}

export interface Digest {
  subject: string;
  headline: DigestFigure;
  supporting: DigestFigure[];
  participation: DigestFigure[];
  evidence: DigestFigure[];
  gaps: DigestGap[];
  limitations: readonly string[];
  /** Standalone cohorts only, per 5.1.5. */
  knowledgeGain?: DigestKnowledgeGain;
  /** Topic coverage and mastery, always both (AC-110). */
  topics?: DigestTopic[];
  /** True when any figure is withheld for small sample, so the email says so. */
  hasWithheld: boolean;
  text: string;
  html: string;
}

function percent(value: number | null): string | null {
  if (value === null) return null;
  return `${(value * 100).toFixed(1)}%`;
}

/**
 * "n = 41 · 95% CI 48.2 to 75.1" or "n = 12, indicative".
 *
 * The interval travels with every proportion (AC-134). A bare percentage invites
 * the reader to treat 3 of 4 as a finding, and a 95 per cent Wilson interval is
 * the honest companion because these proportions sit near 0 or 1 (8.14.1).
 */
function sampleLabel(p: Proportion): string {
  const parts: string[] = [`n = ${p.n}`];

  if (p.interval) {
    parts.push(
      `95% CI ${(p.interval.low * 100).toFixed(1)} to ${(p.interval.high * 100).toFixed(1)}`,
    );
  }

  if (p.n < 30) {
    parts.push("indicative");
    return parts.join(", ");
  }

  return parts.join(" · ");
}

function figure(
  label: string,
  p: Proportion,
  opts: { always?: boolean; suffix?: string } = {},
): DigestFigure {
  if (p.withheld && !opts.always) {
    return {
      label,
      display: null,
      sample: `n = ${p.n}`,
      note: p.withheldReason ?? "Insufficient data",
      withheld: true,
    };
  }
  const shown = percent(p.value);
  return {
    label,
    display: shown === null ? null : `${shown}${opts.suffix ?? ""}`,
    sample: sampleLabel(p),
    ...(p.indicative && p.n > 0 && p.n < 30
      ? { note: "Small sample, treat as indicative" }
      : {}),
  };
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Build the digest.
 *
 * The headline is first-attempt accuracy. The other two accuracy figures are
 * placed directly beneath it with the difference from the headline stated,
 * because showing three percentages without their relationship invites the
 * reader to pick the biggest (AC-82).
 */
export function buildDigest(input: DigestInput): Digest {
  const headline = figure("First-attempt accuracy", input.firstAttemptAccuracy);

  const headlineValue = input.firstAttemptAccuracy.value;
  const difference = (p: Proportion, label: string): DigestFigure => {
    const base = figure(label, p);
    if (base.withheld || p.value === null || headlineValue === null) return base;
    const delta = (p.value - headlineValue) * 100;
    const sign = delta >= 0 ? "+" : "";
    return {
      ...base,
      note: `${sign}${delta.toFixed(1)} points versus the headline`,
    };
  };

  const supporting: DigestFigure[] = [
    difference(input.allAttemptAccuracy, "All-attempt accuracy"),
    difference(input.confidentAccuracy, "Confident accuracy"),
    figure("Calibration, certain and wrong", input.calibration),
  ];

  // Retention is labelled by the gap it was measured at, and withheld when the
  // probe yield was too low to mean anything (5.2.15).
  const retention = figure("Retention", input.retention, {
    suffix: ` at a ${input.retentionGapDays} day gap`,
  });

  supporting.push(retention);

  const participation: DigestFigure[] = [
    {
      label: "Enrolled",
      display: String(input.enrolled),
      sample: "learners on the roster",
    },
    {
      label: "Claimed",
      display: String(input.claimed),
      sample: "learners who signed in at least once",
    },
    {
      label: "Active",
      display: String(input.active),
      sample: "learners active in the last 14 days",
    },
    figure("Completion", input.completion),
    {
      label: "Median DailyChallenge duration",
      display:
        input.medianBurstSeconds === null
          ? null
          : `${Math.round(input.medianBurstSeconds / 60)} minutes`,
      sample: `n = ${input.medianBurstSample} DailyChallenges`,
      ...(input.medianBurstSeconds === null
        ? { note: "Insufficient data", withheld: true }
        : {}),
    },
  ];

  const evidence: DigestFigure[] = [
    figure("Reapplication", input.reapplication),
    figure("Review coverage", input.reviewCoverage),
    {
      label: "Application ladder level",
      display: input.evidenceLevelLabel,
      sample: "computed from reviewed evidence",
    },
    {
      label: "Operator reviewer hours",
      display: `${input.reviewerHours.toFixed(1)} hours`,
      sample: "this period",
    },
  ];

  const all = [headline, ...supporting, ...participation, ...evidence];
  const hasWithheld = all.some((f) => f.withheld === true);

  // Knowledge gain appears only where the design says it can be measured: a
  // standalone cohort with a baseline and an end re-test on the same items. It
  // always carries the matched sample size and the causation limitation, so the
  // number cannot be read as proof of durable learning (AC-67).
  const knowledgeGain = input.knowledgeGain;
  const topicRows = (input.topics ?? []).slice(0, 12);

  const subject = `${input.programmeName}: progress digest, ${formatDate(
    input.periodStart,
  )} to ${formatDate(input.periodEnd)}`;

  const text = renderText(subject, headline, supporting, participation, evidence, input);
  const html = renderHtml(subject, headline, supporting, participation, evidence, input);

  return {
    subject,
    headline,
    supporting,
    participation,
    evidence,
    gaps: input.gaps.slice(0, 3),
    ...(knowledgeGain ? { knowledgeGain } : {}),
    ...(topicRows.length > 0 ? { topics: topicRows } : {}),
    limitations: LIMITATIONS_BLOCK,
    hasWithheld,
    text,
    html,
  };
}

function line(f: DigestFigure): string {
  if (f.display === null) {
    return `  ${f.label}: not available (${f.note ?? "insufficient data"}, ${f.sample})`;
  }
  const note = f.note ? `  ${f.note}` : "";
  return `  ${f.label}: ${f.display} (${f.sample})${note}`;
}

function renderText(
  subject: string,
  headline: DigestFigure,
  supporting: DigestFigure[],
  participation: DigestFigure[],
  evidence: DigestFigure[],
  input: DigestInput,
): string {
  const gaps =
    input.gaps.length === 0
      ? "  No topic gaps to report this period."
      : input.gaps
          .slice(0, 3)
          .map(
            (g, i) =>
              `  ${i + 1}. ${g.topicName}: ${(g.accuracy * 100).toFixed(0)}% (n = ${g.n})`,
          )
          .join("\n");

  return [
    subject,
    "",
    `${input.organisationName}`,
    "",
    "HEADLINE",
    line(headline),
    "",
    "ACCURACY IN CONTEXT",
    ...supporting.map(line),
    "",
    "PARTICIPATION",
    ...participation.map(line),
    "",
    "EVIDENCE",
    ...evidence.map(line),
    "",
    "TOP THREE GAPS",
    gaps,
    "",
    "WHAT THIS DOES NOT TELL YOU",
    ...LIMITATIONS_BLOCK.map((l) => `  - ${l}`),
    "",
    "This digest contains no individual learner names. Named data is available on request from your account manager and is never sent automatically.",
  ].join("\n");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function row(f: DigestFigure): string {
  const value =
    f.display === null
      ? `<span style="color:#5f6a75">Not available</span>`
      : `<strong>${escapeHtml(f.display)}</strong>`;
  const note = f.note
    ? `<br><span style="color:#5f6a75;font-size:13px">${escapeHtml(f.note)}</span>`
    : "";
  return `<tr><td style="padding:8px 0;border-bottom:1px solid #dce3e6">
    <div>${escapeHtml(f.label)}</div>
    <div style="color:#5f6a75;font-size:13px">${escapeHtml(f.sample)}</div>
  </td><td style="padding:8px 0;border-bottom:1px solid #dce3e6;text-align:right">
    ${value}${note}
  </td></tr>`;
}

function renderHtml(
  subject: string,
  headline: DigestFigure,
  supporting: DigestFigure[],
  participation: DigestFigure[],
  evidence: DigestFigure[],
  input: DigestInput,
): string {
  const gaps =
    input.gaps.length === 0
      ? "<p style=\"color:#5f6a75\">No topic gaps to report this period.</p>"
      : `<ol>${input.gaps
          .slice(0, 3)
          .map(
            (g) =>
              `<li>${escapeHtml(g.topicName)}: <strong>${(g.accuracy * 100).toFixed(0)}%</strong> (n = ${g.n})</li>`,
          )
          .join("")}</ol>`;

  return `<!doctype html>
<html lang="en"><body style="margin:0;padding:24px;background:#f7f9fa;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#2e3a42">
<div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #dce3e6;border-radius:12px;padding:24px">
  <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:.02em;text-transform:uppercase;color:#0f6e6e">${escapeHtml(input.organisationName)}</p>
  <h1 style="margin:0 0 4px;font-size:24px;color:#204058">${escapeHtml(subject)}</h1>
  <p style="margin:0 0 20px;color:#5f6a75;font-size:14px">${formatDate(input.periodStart)} to ${formatDate(input.periodEnd)}</p>

  <h2 style="font-size:16px;color:#204058;margin:20px 0 8px">Headline</h2>
  <table style="width:100%;border-collapse:collapse;font-size:15px">${row(headline)}</table>

  <h2 style="font-size:16px;color:#204058;margin:20px 0 8px">Accuracy in context</h2>
  <table style="width:100%;border-collapse:collapse;font-size:15px">${supporting.map(row).join("")}</table>

  <h2 style="font-size:16px;color:#204058;margin:20px 0 8px">Participation</h2>
  <table style="width:100%;border-collapse:collapse;font-size:15px">${participation.map(row).join("")}</table>

  <h2 style="font-size:16px;color:#204058;margin:20px 0 8px">Evidence</h2>
  <table style="width:100%;border-collapse:collapse;font-size:15px">${evidence.map(row).join("")}</table>

  <h2 style="font-size:16px;color:#204058;margin:20px 0 8px">Top three gaps</h2>
  ${gaps}

  <div style="margin-top:24px;padding:16px;background:#fdf0e3;border-radius:12px">
    <h2 style="font-size:16px;color:#204058;margin:0 0 8px">What this does not tell you</h2>
    <ul style="margin:0;padding-left:18px;font-size:14px;color:#2e3a42">
      ${LIMITATIONS_BLOCK.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}
    </ul>
  </div>

  <p style="margin:20px 0 0;font-size:13px;color:#5f6a75">
    This digest contains no individual learner names. Named data is available on request from your account manager and is never sent automatically.
  </p>
</div>
</body></html>`;
}
