/**
 * Gap classification, 03-design-document.md 5.9.
 *
 * A gap is a claim about a cohort, so every gap carries the sample behind it and
 * is withheld below its stated minimum. Reporting "insufficient data" is a
 * better outcome than reporting a gap nobody can act on.
 *
 * Priority order is fixed by 5.9.5: confidently wrong first, because a learner
 * who is certain and wrong will not seek help.
 */

import type { Confidence } from "./types.ts";

export type GapType =
  | "confidently_wrong"
  | "retention"
  | "knowledge"
  | "question";

export interface GapThresholds {
  /** Calibration at least this, per topic. */
  confidentlyWrongRate: number;
  confidentlyWrongMinAttempts: number;
  /** Probe accuracy below this, per topic. */
  retentionBelow: number;
  retentionMinProbes: number;
  /** First-attempt accuracy below this, per topic. */
  knowledgeBelow: number;
  knowledgeMinAttempts: number;
  /** Question accuracy this far below its topic average, in proportion points. */
  questionDropBelowTopic: number;
  questionMinAttempts: number;
}

/** The thresholds from the 5.9 table, in one place so nothing drifts. */
export const DEFAULT_THRESHOLDS: GapThresholds = {
  confidentlyWrongRate: 0.3,
  confidentlyWrongMinAttempts: 30,
  retentionBelow: 0.5,
  retentionMinProbes: 8,
  knowledgeBelow: 0.5,
  knowledgeMinAttempts: 30,
  questionDropBelowTopic: 0.3,
  questionMinAttempts: 20,
};

export type CohortMode = "reinforcement" | "standalone";

export interface TopicAttempt {
  topicId: string;
  topicName: string;
  questionId: string;
  correct: boolean;
  confidence: Confidence;
  isProbe: boolean;
  /** True when a teaching card was on screen immediately before the attempt. */
  isTaughtExposure: boolean;
  /** True for the first unaided attempt on this item. */
  isFirstUnaided: boolean;
  /** True when the question is served before any teaching. */
  isTestFirstQuestion: boolean;
}

export interface Gap {
  type: GapType;
  priority: number;
  topicId: string;
  topicName: string;
  /** The measured value, 0 to 1. */
  value: number;
  /** The threshold it breached, 0 to 1. */
  threshold: number;
  n: number;
  /** Plain label, because the reader is an operator, not a statistician. */
  label: string;
  /** Set when the mode changes how the gap should be read (5.9.1, 5.9.2). */
  interpretation: string;
}

export interface Insufficient {
  type: GapType;
  topicId: string;
  topicName: string;
  n: number;
  required: number;
  message: string;
}

export interface GapReport {
  gaps: Gap[];
  insufficient: Insufficient[];
  /** Gaps cut to the top three, in priority order (6.11 step 2). */
  topThree: Gap[];
}

function rate(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

/**
 * Classify gaps for a cohort.
 *
 * `mode` changes the knowledge gap rule: in standalone mode only test-first
 * questions count, because a taught first exposure may be answered from working
 * memory (5.9.2).
 */
export function classifyGaps(
  attempts: TopicAttempt[],
  mode: CohortMode,
  thresholds: GapThresholds = DEFAULT_THRESHOLDS,
): GapReport {
  const byTopic = new Map<string, TopicAttempt[]>();
  for (const a of attempts) {
    const list = byTopic.get(a.topicId) ?? [];
    list.push(a);
    byTopic.set(a.topicId, list);
  }

  const gaps: Gap[] = [];
  const insufficient: Insufficient[] = [];

  for (const [topicId, list] of byTopic) {
    const topicName = list[0]?.topicName ?? topicId;

    // ---- confidently wrong: calibration among certain attempts
    const certain = list.filter((a) => a.confidence === "certain");
    if (certain.length >= thresholds.confidentlyWrongMinAttempts) {
      const wrong = certain.filter((a) => !a.correct).length;
      const value = rate(wrong, certain.length);
      if (value >= thresholds.confidentlyWrongRate) {
        gaps.push({
          type: "confidently_wrong",
          priority: 1,
          topicId,
          topicName,
          value,
          threshold: thresholds.confidentlyWrongRate,
          n: certain.length,
          label: `Confidently wrong on ${topicName}`,
          interpretation:
            "Learners are sure and wrong here. They will not ask for help, so this needs a person, not a reminder.",
        });
      }
    } else {
      insufficient.push({
        type: "confidently_wrong",
        topicId,
        topicName,
        n: certain.length,
        required: thresholds.confidentlyWrongMinAttempts,
        message: `Insufficient data: ${certain.length} certain attempts, ${thresholds.confidentlyWrongMinAttempts} needed`,
      });
    }

    // ---- retention: probe accuracy
    const probes = list.filter((a) => a.isProbe);
    if (probes.length >= thresholds.retentionMinProbes || probes.length > 0) {
      const value = rate(probes.filter((a) => a.correct).length, probes.length);
      if (probes.length >= thresholds.retentionMinProbes) {
        if (value < thresholds.retentionBelow) {
          gaps.push({
            type: "retention",
            priority: 2,
            topicId,
            topicName,
            value,
            threshold: thresholds.retentionBelow,
            n: probes.length,
            label: `Decay on ${topicName}`,
            interpretation:
              "Knowledge measured at the probe gap has faded here. It needs spacing, not more content.",
          });
        }
      } else if (probes.length > 0) {
        insufficient.push({
          type: "retention",
          topicId,
          topicName,
          n: probes.length,
          required: thresholds.retentionMinProbes,
          message: `Insufficient data: ${probes.length} probe attempts, ${thresholds.retentionMinProbes} needed`,
        });
      }
    }

    // ---- knowledge: first-attempt accuracy, with the mode rule
    const firsts = list.filter((a) => {
      if (!a.isFirstUnaided) return false;
      if (mode === "standalone") {
        // 5.9.2: a taught exposure may draw on working memory, so only
        // test-first questions contribute in standalone mode.
        return a.isTestFirstQuestion && !a.isTaughtExposure;
      }
      return true;
    });

    if (firsts.length >= thresholds.knowledgeMinAttempts) {
      const value = rate(firsts.filter((a) => a.correct).length, firsts.length);
      if (value < thresholds.knowledgeBelow) {
        gaps.push({
          type: "knowledge",
          priority: 3,
          topicId,
          topicName,
          value,
          threshold: thresholds.knowledgeBelow,
          n: firsts.length,
          label: `Knowledge gap on ${topicName}`,
          interpretation:
            mode === "reinforcement"
              ? "The classroom did not land on this topic. The app is showing it, not causing it."
              : "A knowledge gap measured from test-first questions only, because taught items may be answered from memory.",
        });
      }
    } else {
      insufficient.push({
        type: "knowledge",
        topicId,
        topicName,
        n: firsts.length,
        required: thresholds.knowledgeMinAttempts,
        message: `Insufficient data: ${firsts.length} first attempts, ${thresholds.knowledgeMinAttempts} needed`,
      });
    }

    // ---- question: one question far below its topic average
    const topicAccuracy = rate(
      list.filter((a) => a.correct).length,
      list.length,
    );
    const byQuestion = new Map<string, TopicAttempt[]>();
    for (const a of list) {
      const q = byQuestion.get(a.questionId) ?? [];
      q.push(a);
      byQuestion.set(a.questionId, q);
    }
    for (const [questionId, qAttempts] of byQuestion) {
      if (qAttempts.length < thresholds.questionMinAttempts) continue;
      const qAccuracy = rate(
        qAttempts.filter((a) => a.correct).length,
        qAttempts.length,
      );
      const drop = topicAccuracy - qAccuracy;
      if (drop >= thresholds.questionDropBelowTopic) {
        gaps.push({
          type: "question",
          priority: 4,
          topicId,
          topicName,
          value: qAccuracy,
          threshold: topicAccuracy - thresholds.questionDropBelowTopic,
          n: qAttempts.length,
          label: `Question ${questionId} reads badly in ${topicName}`,
          interpretation:
            "One question performs far below its topic. Check the wording and the distractors before assuming the topic is weak.",
        });
      }
    }
  }

  gaps.sort((a, b) => a.priority - b.priority || a.value - b.value);

  return { gaps, insufficient, topThree: gaps.slice(0, 3) };
}

/**
 * Whether a gap type is reportable at all for this cohort.
 * Used by the operator screen to explain why a topic shows nothing (5.9.3).
 */
export function isInsufficient(
  report: GapReport,
  type: GapType,
  topicId: string,
): boolean {
  return report.insufficient.some(
    (i) => i.type === type && i.topicId === topicId,
  );
}