/**
 * Digest assembly, 03-design-document.md 6.11.
 *
 * This is where the whole reporting chain meets: raw attempts and mission rows
 * go in, the measures in metrics.ts are computed, the gaps in gaps.ts are
 * classified, and a client-ready digest comes out. If any of those disagree
 * about a denominator, this is where it shows.
 */

import {
  computeMeasures,
  evidenceLevel,
  knowledgeGain,
  type AttemptRecord,
  type MissionCounts,
} from "./metrics.ts";
import { classifyGaps, type CohortMode, type TopicAttempt } from "./gaps.ts";
import {
  buildDigest,
  type Digest,
  type DigestInput,
  type DigestKnowledgeGain,
  type DigestTopic,
} from "./digest.ts";

/** An item in the programme, with the topic it belongs to. */
export interface ItemRecord {
  questionId: string;
  topicId: string;
}

/** Per-item tallies, enough to spot a distractor nobody picks. */
export interface ItemChoiceRecord {
  questionId: string;
  /** Index chosen, per attempt. */
  chosenIndex: number;
  /** How many options the item has. */
  optionCount: number;
}

export interface CohortReportingInput {
  organisationName: string;
  programmeName: string;
  periodStart: Date;
  periodEnd: Date;

  /** Learners on the roster, and how many have claimed. */
  enrolled: number;
  claimed: number;
  active: number;

  DailyChallengesCompleted: number;
  DailyChallengesExpected: number;
  /** Every DailyChallenge duration in seconds, for the median. */
  DailyChallengeDurationsSeconds: number[];

  attempts: AttemptRecord[];
  missions: MissionCounts;

  /** Probe gap in days for this programme, for labelling retention. */
  retentionGapDays: number;

  /** Reviewer time, for the operator hours line. */
  reviewerMinutes: number;

  /** Topic names and the gap classification input. */
  topics: Array<{ id: string; name: string }>;
  topicAttempts: TopicAttempt[];
  mode: CohortMode;

  /**
   * Items in the programme, used for coverage and mastery. Without this the
   * digest reports gaps only and says nothing about how much of each topic was
   * covered.
   */
  items?: ItemRecord[];

  /**
   * Which option each attempt chose, per item. Needed to say whether any
   * distractor was never picked.
   */
  itemChoices?: ItemChoiceRecord[];

  /**
   * Baseline and end re-test attempts, for a standalone cohort. Absent in
   * reinforcement mode, where the design says gain cannot be measured.
   */
  baselineAttempts?: Array<{ questionId: string; correct: boolean }>;
  endRetestAttempts?: Array<{ questionId: string; correct: boolean }>;
}

/** Median of a list, or null when empty. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const a = sorted[mid - 1];
  const b = sorted[mid];
  if (a === undefined || b === undefined) return null;
  return (a + b) / 2;
}

/**
 * Coverage and mastery for every topic, always both (AC-110).
 *
 * Coverage is how much of the topic has been attempted at least once. Mastery is
 * how much of it is held at the top rung. A report that shows only one of them
 * lets a reader assume the other, which is the mistake the criterion exists to
 * prevent.
 */
export function topicCoverageAndMastery(args: {
  items: ItemRecord[];
  attempts: AttemptRecord[];
  masteredItemIds: Set<string>;
  topicNames: Map<string, string>;
}): DigestTopic[] {
  const topicOf = new Map(args.items.map((i) => [i.questionId, i.topicId]));

  // Two separate sets per topic. Sharing one set is how coverage ended up
  // counting mastered markers as if they were seen items.
  const byTopic = new Map<
    string,
    { total: number; seen: Set<string>; mastered: Set<string> }
  >();

  for (const item of args.items) {
    const row = byTopic.get(item.topicId) ?? {
      total: 0,
      seen: new Set<string>(),
      mastered: new Set<string>(),
    };
    row.total += 1;
    byTopic.set(item.topicId, row);
  }

  for (const attempt of args.attempts) {
    if (attempt.isTaughtExposure) continue;
    const topicId = topicOf.get(attempt.questionId);
    if (!topicId) continue;
    const row = byTopic.get(topicId);
    if (!row) continue;
    row.seen.add(attempt.questionId);
    if (args.masteredItemIds.has(attempt.questionId)) {
      row.mastered.add(attempt.questionId);
    }
  }

  const rows: DigestTopic[] = [];
  for (const [topicId, row] of byTopic) {
    const name = args.topicNames.get(topicId);
    if (!name) continue;
    rows.push({
      topicName: name,
      coverage: row.total === 0 ? 0 : row.seen.size / row.total,
      mastery: row.total === 0 ? 0 : row.mastered.size / row.total,
      items: row.total,
    });
  }

  // Weakest coverage first, so the reader sees where the course is thin.
  return rows.sort((a, b) => a.coverage - b.coverage);
}

export interface DeadDistractor {
  questionId: string;
  /** 0-based option index nobody or almost nobody chose. */
  optionIndex: number;
  /** Share of attempts on the item that chose it, 0 to 1. */
  share: number;
  attempts: number;
}

/**
 * Distractors chosen by fewer than 5 per cent of attempts on that item (AC-135).
 *
 * An option nobody ever picks is carrying no weight. It makes the item easier
 * than its length suggests and wastes the learner's reading time, so the report
 * surfaces it for the author to fix.
 */
export function deadDistractors(
  choices: ItemChoiceRecord[],
  threshold = 0.05,
): DeadDistractor[] {
  const byItem = new Map<string, { optionCount: number; counts: Map<number, number>; total: number }>();

  for (const c of choices) {
    const row = byItem.get(c.questionId) ?? {
      optionCount: c.optionCount,
      counts: new Map<number, number>(),
      total: 0,
    };
    row.counts.set(c.chosenIndex, (row.counts.get(c.chosenIndex) ?? 0) + 1);
    row.total += 1;
    byItem.set(c.questionId, row);
  }

  const out: DeadDistractor[] = [];
  for (const [questionId, row] of byItem) {
    if (row.total === 0) continue;
    for (let index = 0; index < row.optionCount; index += 1) {
      const count = row.counts.get(index) ?? 0;
      const share = count / row.total;
      if (share < threshold) {
        out.push({ questionId, optionIndex: index, share, attempts: row.total });
      }
    }
  }

  return out.sort((a, b) => a.share - b.share);
}

/**
 * Build the digest for a cohort.
 *
 * Every figure is derived here rather than passed in, so the email cannot
 * disagree with the measures screen: both call computeMeasures.
 */
export function buildCohortDigest(input: CohortReportingInput): Digest {
  const measures = computeMeasures({
    attempts: input.attempts,
    DailyChallengesCompleted: input.DailyChallengesCompleted,
    DailyChallengesExpected: input.DailyChallengesExpected,
    missions: input.missions,
    followupsAnswered: 0,
    followupsApplied: 0,
  });

  const gaps = classifyGaps(input.topicAttempts, input.mode);
  const level = evidenceLevel({
    missionsSubmittedAny: input.missions.submitted,
    sampledCoverage: measures.sampledCoverage.value,
    reviewAcceptance: measures.reviewAcceptance.value,
  });

  const topicName = new Map(input.topics.map((t) => [t.id, t.name]));

  // Knowledge gain only for a standalone cohort with both a baseline and an end
  // re-test. Reinforcement mode has no baseline, so reporting a gain there would
  // be inventing one.
  let gain: DigestKnowledgeGain | undefined;
  if (
    input.mode === "standalone" &&
    input.baselineAttempts &&
    input.endRetestAttempts
  ) {
    gain = knowledgeGain(input.baselineAttempts, input.endRetestAttempts);
  }

  // Topic coverage beside mastery, when the items are known.
  const topics = input.items
    ? topicCoverageAndMastery({
        items: input.items,
        attempts: input.attempts,
        masteredItemIds: masteredIds(input.attempts),
        topicNames: topicName,
      })
    : undefined;

  const digestInput: DigestInput = {
    organisationName: input.organisationName,
    programmeName: input.programmeName,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    enrolled: input.enrolled,
    claimed: input.claimed,
    active: input.active,
    completion: measures.completion,
    medianBurstSeconds: median(input.DailyChallengeDurationsSeconds),
    medianBurstSample: input.DailyChallengeDurationsSeconds.length,
    firstAttemptAccuracy: measures.firstAttemptAccuracy,
    allAttemptAccuracy: measures.allAttemptAccuracy,
    confidentAccuracy: measures.confidentAccuracy,
    calibration: measures.calibration,
    retention: measures.retention,
    retentionGapDays: input.retentionGapDays,
    reapplication: measures.reapplication,
    reviewCoverage: measures.blendedCoverage,
    evidenceLevelLabel: level.label,
    reviewerHours: input.reviewerMinutes / 60,
    gaps: gaps.topThree.map((g) => ({
      topicName: topicName.get(g.topicId) ?? g.topicName,
      accuracy: g.value,
      n: g.n,
    })),
    ...(gain ? { knowledgeGain: gain } : {}),
    ...(topics && topics.length > 0 ? { topics } : {}),
  };

  return buildDigest(digestInput);
}

/**
 * Items held at the top rung, taken from the attempts themselves.
 *
 * Mastery is read from `rung_after` rather than asserted, so the coverage figure
 * and the mastery figure come from the same evidence.
 */
function masteredIds(attempts: AttemptRecord[], topRung = 5): Set<string> {
  const out = new Set<string>();
  for (const a of attempts) {
    if (a.rungAfter !== null && a.rungAfter !== undefined && a.rungAfter >= topRung) {
      out.add(a.questionId);
    }
  }
  return out;
}

/**
 * Whether the digest may be sent at all, 6.11.
 *
 * With no contacts configured the digest is not sent and the operator is
 * notified. Sending nothing silently is the failure this check prevents.
 */
export function digestEligibility(args: {
  contactCount: number;
  /** True when the period has at least one learner with any activity. */
  hasActivity: boolean;
}): { send: boolean; reason?: string } {
  if (args.contactCount <= 0) {
    return {
      send: false,
      reason:
        "No client contacts are configured, so the digest was not sent. The operator has been notified.",
    };
  }
  if (!args.hasActivity) {
    return {
      send: false,
      reason:
        "No learner activity in this period, so the digest would be empty and was not sent.",
    };
  }
  return { send: true };
}
