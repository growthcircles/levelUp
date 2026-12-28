/**
 * Content linter, 03-design-document.md 3.5.
 *
 * Publish is blocked by errors; warnings may be overridden with a note. The
 * point of this module is that the competitor's weakest score was content
 * quality, and most of its defects were mechanically detectable: verbatim
 * answers, absurd distractors, leftover copy from another programme, and
 * missions that contradicted themselves.
 *
 * Every rule is deterministic so it can be tested and so an author can predict
 * the outcome.
 */

export interface LintQuestion {
  id: string;
  topicId: string;
  stem: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  optionRationales?: string[];
  teachFirst: boolean;
  difficulty: 1 | 2 | 3;
}

export interface LintMission {
  id: string;
  topicId: string;
  title: string;
  brief: string;
  doneCriteria: string;
  evidenceType: string | null;
  windowHours: number;
  suggestedMinutes?: number | null;
}

export interface LintProgramme {
  id: string;
  DailyChallengeSize: number;
  lengthDays: number;
  topics: Array<{ id: string; name: string }>;
  questions: LintQuestion[];
  missions: LintMission[];
  /** Terms carried over from the programme this was duplicated from (AC-92). */
  sourceTerms?: string[];
}

export type LintSeverity = "error" | "warning";

export interface LintIssue {
  severity: LintSeverity;
  code: string;
  message: string;
  questionId?: string;
  missionId?: string;
  topicId?: string;
}

export interface LintResult {
  ok: boolean;
  errors: LintIssue[];
  warnings: LintIssue[];
}

const ALL_OF_ABOVE = /\b(all|none) of the above\b/i;
const NEGATIVE_STEM =
  /\b(which is not|is not (acceptable|correct|true|allowed|permitted)|not acceptable|not correct|not true|except|incorrect)\b/i;
const DEFINITION_STEM =
  /^\s*(what is|what are|define|which of the following is (a |an )?(definition|term)|the definition of)/i;

const IDIOMS = [
  "at the end of the day",
  "ball park",
  "ballpark",
  "bite the bullet",
  "circle back",
  "low hanging fruit",
  "move the needle",
  "on the same page",
  "touch base",
  "think outside the box",
  "in the loop",
  "heads up",
  "no brainer",
];

function normalise(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

function words(s: string): string[] {
  return normalise(s)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);
}

function overlap(a: string, b: string): number {
  const setB = new Set(words(b));
  return words(a).filter((w) => setB.has(w)).length;
}

function sentences(s: string): string[] {
  return s
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function sentenceWordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

/** Extract durations like "1 hour" or "30 minutes" as minutes. */
function durations(s: string): number[] {
  const out: number[] = [];
  const re = /\b(\d{1,2})\s*(hour|hours|hr|hrs|minute|minutes|min|mins)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const n = Number(m[1]);
    const unit = (m[2] ?? "").toLowerCase();
    out.push(unit.startsWith("h") ? n * 60 : n);
  }
  return out;
}

export function lintProgramme(p: LintProgramme): LintResult {
  const issues: LintIssue[] = [];
  const topicIds = new Set(p.topics.map((t) => t.id));

  // ---- programme level
  if (p.DailyChallengeSize >= 8 && p.topics.length < 4) {
    issues.push({
      severity: "error",
      code: "programme.too_few_topics",
      message: `DailyChallenge size is ${p.DailyChallengeSize}, which requires at least four topics. This programme has ${p.topics.length}.`,
    });
  }
  if (p.questions.length < p.DailyChallengeSize) {
    issues.push({
      severity: "error",
      code: "programme.bank_too_small",
      message: `Only ${p.questions.length} questions are published, which is fewer than the DailyChallenge size of ${p.DailyChallengeSize}. A DailyChallenge could not be filled.`,
    });
  }
  const missionCap = Math.max(2, Math.round(p.lengthDays * 0.3));
  if (p.missions.length > missionCap) {
    issues.push({
      severity: "error",
      code: "programme.too_many_missions",
      message: `${p.missions.length} missions is above the cap of ${missionCap} for a ${p.lengthDays} day programme.`,
    });
  }

  // ---- per topic coverage
  const perTopic = new Map<string, number>();
  for (const q of p.questions) {
    perTopic.set(q.topicId, (perTopic.get(q.topicId) ?? 0) + 1);
  }
  for (const t of p.topics) {
    const n = perTopic.get(t.id) ?? 0;
    if (n < 5) {
      issues.push({
        severity: "warning",
        code: "topic.thin_coverage",
        message: `Topic "${t.name}" has ${n} questions. Five or more keeps spacing from repeating items.`,
        topicId: t.id,
      });
    }
  }

  // ---- per question
  const seenStems = new Map<string, string>();
  for (const q of p.questions) {
    const correct = q.options[q.correctIndex];
    const distractors = q.options.filter((_, i) => i !== q.correctIndex);

    if (!topicIds.has(q.topicId)) {
      issues.push({
        severity: "error",
        code: "question.orphan_topic",
        message: `Question ${q.id} is tagged to topic ${q.topicId}, which is not in this programme.`,
        questionId: q.id,
      });
    }

    const stemKey = normalise(q.stem);
    const firstWithStem = seenStems.get(stemKey);
    if (firstWithStem) {
      issues.push({
        severity: "error",
        code: "question.duplicate_stem",
        message: `Question ${q.id} repeats the stem of ${firstWithStem}.`,
        questionId: q.id,
      });
    } else {
      seenStems.set(stemKey, q.id);
    }

    if (!q.explanation.trim()) {
      issues.push({
        severity: "error",
        code: "question.missing_explanation",
        message: `Question ${q.id} has no explanation. Every answer is explained, right or wrong.`,
        questionId: q.id,
      });
    }

    if (q.options.length < 3) {
      issues.push({
        severity: "error",
        code: "question.too_few_options",
        message: `Question ${q.id} has ${q.options.length} options. Three is the minimum.`,
        questionId: q.id,
      });
    }

    if (q.options.length !== new Set(q.options.map(normalise)).size) {
      issues.push({
        severity: "error",
        code: "question.duplicate_options",
        message: `Question ${q.id} has duplicate options.`,
        questionId: q.id,
      });
    }

    if (correct === undefined) {
      issues.push({
        severity: "error",
        code: "question.correct_index_out_of_range",
        message: `Question ${q.id} points at option ${q.correctIndex}, which does not exist.`,
        questionId: q.id,
      });
      continue; // later rules need the text
    }

    // Distractor quality. Checked across every option, because "all of the
    // above" is just as bad when it is the correct answer.
    if (q.options.some((d) => ALL_OF_ABOVE.test(d))) {
      issues.push({
        severity: "warning",
        code: "question.all_of_the_above",
        message: `Question ${q.id} uses "all of the above" or similar, which tests reading rather than judgement.`,
        questionId: q.id,
      });
    }

    const longestDistractor = Math.max(0, ...distractors.map((d) => d.length));
    if (
      distractors.length > 0 &&
      correct.length > longestDistractor * 1.6 &&
      correct.length - longestDistractor > 20
    ) {
      issues.push({
        severity: "warning",
        code: "question.answer_giveaway",
        message: `In question ${q.id} the correct option is much longer than every distractor, which gives the answer away.`,
        questionId: q.id,
      });
    }

    if (NEGATIVE_STEM.test(q.stem)) {
      issues.push({
        severity: "warning",
        code: "question.negative_phrasing",
        message: `Question ${q.id} is negatively phrased, which is a common source of misreading.`,
        questionId: q.id,
      });
    }

    // Verbatim recall: the correct option echoes the stem.
    const echoed = overlap(q.stem, correct);
    const stemWords = words(q.stem).length;
    if (stemWords >= 3 && echoed >= Math.min(4, stemWords)) {
      issues.push({
        severity: "warning",
        code: "question.verbatim_answer",
        message: `Question ${q.id} repeats most of its stem in the correct option, so it tests recall of wording rather than judgement.`,
        questionId: q.id,
      });
    }

    // A definition stem that also echoes its answer is the worst combination.
    if (DEFINITION_STEM.test(q.stem) && echoed >= 2) {
      issues.push({
        severity: "warning",
        code: "question.definition_stem",
        message: `Question ${q.id} asks for a definition and repeats it in the answer. Make it a scenario, or keep it only where the wording itself is the competence.`,
        questionId: q.id,
      });
    }

    // Test-first questions must be answerable by reasoning.
    if (!q.teachFirst && overlap(q.stem, correct) === 0 && overlap(q.stem, distractors.join(" ")) === 0) {
      issues.push({
        severity: "warning",
        code: "question.unguessable",
        message: `Question ${q.id} is served before any teaching but shares no vocabulary with its options, so a learner must guess.`,
        questionId: q.id,
      });
    }

    // Readability. The audience reads English as a second language (8.6).
    const allText = [q.stem, q.explanation, ...q.options].join(" ");
    for (const s of sentences(allText)) {
      if (sentenceWordCount(s) > 25) {
        issues.push({
          severity: "warning",
          code: "copy.long_sentence",
          message: `Question ${q.id} contains a sentence of ${sentenceWordCount(s)} words. Shorter is easier to follow.`,
          questionId: q.id,
        });
        break;
      }
    }
    const lower = normalise(allText);
    const idiom = IDIOMS.find((i) => lower.includes(i));
    if (idiom) {
      issues.push({
        severity: "warning",
        code: "copy.idiom",
        message: `Question ${q.id} uses the idiom "${idiom}", which will not survive translation.`,
        questionId: q.id,
      });
    }

    // Leftover terms from the source programme (AC-92).
    if (p.sourceTerms) {
      for (const term of p.sourceTerms) {
        if (term.trim() && lower.includes(normalise(term))) {
          issues.push({
            severity: "warning",
            code: "copy.leftover_term",
            message: `Question ${q.id} contains "${term}", carried over from the programme this was copied from.`,
            questionId: q.id,
          });
        }
      }
    }
  }

  // ---- per mission
  for (const m of p.missions) {
    if (!m.evidenceType) {
      issues.push({
        severity: "error",
        code: "mission.no_evidence_type",
        message: `Mission ${m.id} has no evidence type. Every mission states what counts as evidence.`,
        missionId: m.id,
      });
    }
    if (!topicIds.has(m.topicId)) {
      issues.push({
        severity: "error",
        code: "mission.orphan_topic",
        message: `Mission ${m.id} is tagged to topic ${m.topicId}, which is not in this programme.`,
        missionId: m.id,
      });
    }

    // Internal consistency: the brief and the done criteria must agree on time.
    const inBrief = durations(m.brief);
    const inCriteria = durations(m.doneCriteria);
    if (
      inBrief.length > 0 &&
      inCriteria.length > 0 &&
      Math.min(...inBrief) !== Math.min(...inCriteria)
    ) {
      issues.push({
        severity: "warning",
        code: "mission.duration_conflict",
        message: `Mission ${m.id} states ${Math.min(...inBrief)} minutes in the brief and ${Math.min(...inCriteria)} minutes in the done criteria.`,
        missionId: m.id,
      });
    }

    const missionText = normalise([m.title, m.brief, m.doneCriteria].join(" "));
    const idiom = IDIOMS.find((i) => missionText.includes(i));
    if (idiom) {
      issues.push({
        severity: "warning",
        code: "copy.idiom",
        message: `Mission ${m.id} uses the idiom "${idiom}".`,
        missionId: m.id,
      });
    }
    if (p.sourceTerms) {
      for (const term of p.sourceTerms) {
        if (term.trim() && missionText.includes(normalise(term))) {
          issues.push({
            severity: "warning",
            code: "copy.leftover_term",
            message: `Mission ${m.id} contains "${term}", carried over from the source programme.`,
            missionId: m.id,
          });
        }
      }
    }
  }

  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");
  return { ok: errors.length === 0, errors, warnings };
}
