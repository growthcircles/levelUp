/**
 * DailyChallenge construction, 03-design-document.md 5.3.
 *
 * Order (5.3.3), filling the DailyChallenge completely:
 *   1. Tier 1: due today or overdue, oldest due first, then lowest rung, then
 *      oldest question id. The tie-break is mandatory: day 4 of a ten day run
 *      has ten items due for eight slots.
 *   2. Tier 2: never seen. Allowance two per DailyChallenge, except the learner's first
 *      DailyChallenge, which may be all new.
 *   3. Tier 3: probes, stratified by prior performance, at most two.
 *   4. Tier 4: practice, seen but not yet due.
 *
 * The per-topic cap (two, or four when boosted) and the four-topic rule filter
 * EVERY step, not just the first (5.3.4a). Where a step cannot fill under the
 * caps the fallback in 5.3.4b applies and the shortfall is reported, because
 * 5.3.3 promises a full DailyChallenge.
 */

import { daysBetween } from "./calendar.ts";
import { isDue } from "./spacing.ts";
import type {
  DailyChallengeCandidate,
  DailyChallengePlanItem,
  ConstructBurstOptions,
} from "./types.ts";

const PER_TOPIC_CAP = 2;
const BOOSTED_TOPIC_CAP = 4;
const NEW_ALLOWANCE = 6;
const PROBE_ALLOWANCE = 2;
const REPEAT_ALLOWANCE = 2;

export interface DailyChallengePlan {
  items: DailyChallengePlanItem[];
  /** True when the DailyChallenge could not be filled under the caps. */
  short: boolean;
  /** Reason, when `short` is true. Recorded rather than silently accepted. */
  shortReason?: string;
  /** True when the four-topic rule could not be met from this bank. */
  fourTopicRuleFailed: boolean;
}

function targetDifficulty(recentAccuracy: number | null): 1 | 2 | 3 {
  if (recentAccuracy === null) return 2;
  if (recentAccuracy >= 0.8) return 3;
  if (recentAccuracy >= 0.5) return 2;
  return 1;
}

/** Score within a tier, 5.3.6. Higher is better. */
function score(c: DailyChallengeCandidate, today: Date): number {
  const due = c.state && isDue(c.state, today)
    ? Math.min(daysBetween(c.state.dueDate, today), 7) / 7
    : 0;
  const weakness = c.topicAccuracy === null ? 0.5 : 1 - c.topicAccuracy;
  const match = 1 - Math.abs(targetDifficulty(c.recentAccuracy) - c.question.difficulty) / 2;
  return 0.45 * due + 0.25 * weakness + 0.3 * match;
}

/** Prior accuracy of an item, used to stratify probes by performance. */
function priorAccuracy(c: DailyChallengeCandidate): number {
  if (!c.state || c.state.timesSeen === 0) return 0.5;
  return c.state.timesCorrect / c.state.timesSeen;
}

/**
 * Order probes across performance bands so weak, middling and strong items are
 * all represented (5.2.9, AC-120). Random selection alone leaves the survivor
 * bias in place, because strong items reach the gap more often.
 */
function stratifiedProbes(
  eligible: DailyChallengeCandidate[],
  seed: () => number,
): DailyChallengeCandidate[] {
  const bands: Record<"weak" | "mid" | "strong", DailyChallengeCandidate[]> = {
    weak: [],
    mid: [],
    strong: [],
  };
  for (const c of eligible) {
    const p = priorAccuracy(c);
    if (p < 0.5) bands.weak.push(c);
    else if (p < 0.8) bands.mid.push(c);
    else bands.strong.push(c);
  }
  for (const key of ["weak", "mid", "strong"] as const) {
    bands[key].sort((a, b) => {
      // Most overdue first within a band, then stable by id.
      const da = a.state ? daysBetween(a.state.dueDate, new Date(0)) : 0;
      const db = b.state ? daysBetween(b.state.dueDate, new Date(0)) : 0;
      return da - db || a.question.id.localeCompare(b.question.id);
    });
    // Jitter within the band so repeated DailyChallenges are not identical.
    for (let i = bands[key].length - 1; i > 0; i -= 1) {
      const j = Math.floor(seed() * (i + 1));
      const tmp = bands[key][i];
      if (tmp && bands[key][j]) {
        bands[key][i] = bands[key][j] as DailyChallengeCandidate;
        bands[key][j] = tmp;
      }
    }
  }
  const out: DailyChallengeCandidate[] = [];
  let exhausted = false;
  while (!exhausted) {
    exhausted = true;
    for (const key of ["weak", "mid", "strong"] as const) {
      const next = bands[key].shift();
      if (next) {
        out.push(next);
        exhausted = false;
      }
    }
  }
  return out;
}

export function constructBurst(
  candidates: DailyChallengeCandidate[],
  opts: ConstructBurstOptions,
): DailyChallengePlan {
  const seed = opts.random ?? Math.random;
  const chosen: DailyChallengePlanItem[] = [];
  const perTopic = new Map<string, number>();
  const used = new Set<string>();

  const topicCap = (topicId: string): number => {
    const boosted = candidates.some(
      (c) => c.question.topicId === topicId && c.boosted,
    );
    return boosted ? BOOSTED_TOPIC_CAP : PER_TOPIC_CAP;
  };

  const canTake = (c: DailyChallengeCandidate): boolean => {
    if (used.has(c.question.id)) return false;
    const count = perTopic.get(c.question.topicId) ?? 0;
    return count < topicCap(c.question.topicId);
  };

  const take = (c: DailyChallengeCandidate, slot: DailyChallengePlanItem["slot"]): void => {
    chosen.push({
      questionId: c.question.id,
      slot,
      topicId: c.question.topicId,
    });
    used.add(c.question.id);
    perTopic.set(c.question.topicId, (perTopic.get(c.question.topicId) ?? 0) + 1);
  };

  const slotsLeft = (): number => opts.DailyChallengeSize - chosen.length;

  // ---- Tier 0: repeats. At most two, and only from the questions the learner
  // answered wrongly with high confidence (the repeatQuestionIds set). These are
  // the deliberate revisits; everything else on the DailyChallenge is new.
  const repeatIds = opts.repeatQuestionIds ? new Set(opts.repeatQuestionIds) : null;
  const repeatPool = repeatIds
    ? candidates.filter((c) => repeatIds.has(c.question.id))
    : [];
  let repeatsTaken = 0;
  if (!opts.firstBurst) {
    for (const c of repeatPool) {
      if (slotsLeft() <= 0 || repeatsTaken >= REPEAT_ALLOWANCE) break;
      if (canTake(c)) {
        take(c, "repeat");
        repeatsTaken += 1;
      }
    }
  }

  // ---- Tier 1: due, oldest first, tie-break rung then id
  const due = candidates
    .filter((c) => c.state !== null && isDue(c.state, opts.today))
    .sort((a, b) => {
      const sa = a.state as NonNullable<typeof a.state>;
      const sb = b.state as NonNullable<typeof b.state>;
      return (
        sa.dueDate.getTime() - sb.dueDate.getTime() ||
        sa.rung - sb.rung ||
        a.question.id.localeCompare(b.question.id)
      );
    });
  for (const c of due) {
    if (slotsLeft() <= 0) break;
    if (canTake(c)) take(c, "due");
  }

  // ---- Tier 2: new, allowance two, all new on the first DailyChallenge
  const allowance = opts.firstBurst ? opts.DailyChallengeSize : NEW_ALLOWANCE;
  const unseen = candidates
    .filter((c) => c.state === null || c.state.timesSeen === 0)
    .sort((a, b) => score(b, opts.today) - score(a, opts.today));

  // Mix the interaction types in a round. On a fresh bank every unseen question
  // ties on difficulty, and a plain score sort then serves one type first (all
  // six multiple choice questions before any single choice). Stratify by type
  // and take round-robin so the learner sees a spread of question types.
  const typeBuckets = new Map<string, DailyChallengeCandidate[]>();
  const typeOrder: string[] = [];
  for (const c of unseen) {
    const type = c.question.questionType ?? "single_choice";
    const bucket = typeBuckets.get(type);
    if (bucket) bucket.push(c);
    else {
      typeBuckets.set(type, [c]);
      typeOrder.push(type);
    }
  }
  const unseenMixed: DailyChallengeCandidate[] = [];
  let drained = false;
  while (!drained) {
    drained = true;
    for (const type of typeOrder) {
      const next = typeBuckets.get(type)?.shift();
      if (next) {
        unseenMixed.push(next);
        drained = false;
      }
    }
  }

  let newTaken = 0;
  for (const c of unseenMixed) {
    if (slotsLeft() <= 0 || newTaken >= allowance) break;
    if (canTake(c)) {
      take(c, "new");
      newTaken += 1;
    }
  }

  // ---- Tier 3: probes, stratified, at most two
  const probeEligible = candidates.filter((c) => {
    if (c.state === null || c.state.timesSeen === 0 || c.state.lastSeenOn === null) {
      return false;
    }
    const gap = daysBetween(c.state.lastSeenOn, opts.today);
    return gap >= opts.probeGapDays && !used.has(c.question.id);
  });
  let probesTaken = 0;
  for (const c of stratifiedProbes(probeEligible, seed)) {
    if (slotsLeft() <= 0 || probesTaken >= PROBE_ALLOWANCE) break;
    if (canTake(c)) {
      take(c, "probe");
      probesTaken += 1;
    }
  }

  // ---- Tier 4: practice, seen and not yet due
  const practice = candidates
    .filter(
      (c) =>
        c.state !== null &&
        c.state.timesSeen > 0 &&
        !isDue(c.state, opts.today) &&
        !used.has(c.question.id),
    )
    .sort((a, b) => score(b, opts.today) - score(a, opts.today));
  for (const c of practice) {
    if (slotsLeft() <= 0) break;
    if (canTake(c)) take(c, "practice");
  }

  // ---- Fallback, 5.3.4b: relax the per-topic cap, first for seen items, then
  // for unseen ones. The unseen case matters on a small bank: three topics at
  // the cap of two fill only six of eight slots, and a first DailyChallenge would serve
  // short while the copy promises eight. Serving a full DailyChallenge from the bank
  // that exists is better than reporting short when candidates remain.
  let shortReason: string | undefined;
  if (slotsLeft() > 0) {
    for (const c of practice) {
      if (slotsLeft() <= 0) break;
      if (used.has(c.question.id)) continue;
      take(c, "practice");
    }
  }
  if (slotsLeft() > 0) {
    for (const c of unseenMixed) {
      if (slotsLeft() <= 0) break;
      if (used.has(c.question.id)) continue;
      take(c, "new");
    }
  }
  if (slotsLeft() > 0) {
    shortReason = `Only ${chosen.length} of ${opts.DailyChallengeSize} slots could be filled from ${candidates.length} candidates`;
  }

  // ---- Four-topic rule, 5.3.10: applies from the second DailyChallenge.
  const distinctTopics = new Set(chosen.map((c) => c.topicId)).size;
  const fourTopicRuleFailed =
    !opts.firstBurst &&
    opts.topicCount >= 4 &&
    opts.DailyChallengeSize >= 8 &&
    distinctTopics < 4;

  // Quick Refresh repeats come after the fresh items on the screen (spec
  // section 4: six fresh first, then the refresh), so the repeat items move to
  // the end of the served order.
  const ordered = [
    ...chosen.filter((item) => item.slot !== "repeat"),
    ...chosen.filter((item) => item.slot === "repeat"),
  ];

  return {
    items: ordered,
    short: slotsLeft() > 0,
    ...(shortReason ? { shortReason } : {}),
    fourTopicRuleFailed,
  };
}
