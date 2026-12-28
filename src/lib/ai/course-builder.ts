/**
 * Building a course from a document.
 *
 * The model proposes, this module decides. Everything it proposes goes through
 * three gates before it becomes a reviewable item:
 *
 *   1. It must parse into one of the five question types and satisfy their rules.
 *   2. It must carry a verbatim quote that actually appears in the source. A
 *      plausible question with no basis in the document is the failure mode that
 *      makes AI generated training dangerous, so no quote, no item.
 *   3. It arrives as pending. Nothing here can create a question.
 *
 * The model call is injected, which is what lets the whole pipeline be tested
 * without a network or a bill.
 */

import {
  gradeResponse,
  validateQuestion,
  type QuestionAnswer,
  type QuestionBody,
  type QuestionType,
} from "../domain/question-types.ts";

export interface GeneratedTopic {
  title: string;
  summary: string;
  quote: string;
}

/** The flat shape the model returns. Deliberately not a JSON union. */
export interface RawQuestion {
  type: QuestionType;
  stem: string;
  explanation: string;
  teachback?: string;
  difficulty: number;
  quote: string;
  page?: number;
  // single and multi choice
  options?: Array<{ text: string; correct?: boolean }>;
  // fill the blank
  prompt?: string;
  blanks?: Array<{ accepted: string[] }>;
  // ordering
  items?: string[];
  order?: number[];
  // categorise
  buckets?: string[];
  bucketByItem?: number[];
}

export interface MappedQuestion {
  type: QuestionType;
  stem: string;
  body: QuestionBody;
  answer: QuestionAnswer;
  explanation: string;
  teachback: string | null;
  difficulty: 1 | 2 | 3;
  citation: { quote: string; page: number | null };
}

export interface RejectedItem {
  stem: string;
  reason: string;
}

/**
 * Normalise text for comparison: lower case, punctuation removed, single spaces.
 *
 * Used only to check whether a quote appears in the source. It is deliberately
 * forgiving about punctuation and spacing, because extraction and the model will
 * disagree about both, and strict about words, because that is the claim.
 */
export function normaliseForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function quoteAppearsInSource(quote: string, source: string): boolean {
  const q = normaliseForMatch(quote);
  if (q.length < 20) return false;
  return normaliseForMatch(source).includes(q);
}

/** Small stable hash of the stem, used only to vary answer position. */
function stemHash(stem: string): number {
  let hash = 2166136261;
  for (let i = 0; i < stem.length; i += 1) {
    hash ^= stem.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Rotate options so the correct answer does not sit at position zero.
 *
 * Models put the correct option first almost every time (29 of the first 35
 * generated questions had it at index 0). Served order is shuffled per DailyChallenge, so
 * a learner rarely sees the bias, but the bank itself should not teach "pick A".
 * The target position is derived deterministically from the stem, so the same
 * question always maps the same way and tests stay stable.
 */
function rotateOptions<T>(
  items: T[],
  offset: number,
): { items: T[]; remap: (oldIndex: number) => number } {
  const len = items.length;
  if (len <= 1) return { items, remap: (i) => i };
  const o = ((offset % len) + len) % len;
  return {
    items: [...items.slice(o), ...items.slice(0, o)],
    remap: (oldIndex: number) => (oldIndex - o + len) % len,
  };
}

/** Turn the flat model output into a typed question, or say why it cannot be. */
export function mapQuestion(raw: RawQuestion): MappedQuestion | { error: string } {
  const difficulty = Math.min(3, Math.max(1, Math.round(raw.difficulty || 2))) as
    | 1
    | 2
    | 3;

  let body: QuestionBody;
  let answer: QuestionAnswer;

  switch (raw.type) {
    case "single_choice": {
      const rawOptions = (raw.options ?? []).map((o) => o.text);
      const rawCorrect = (raw.options ?? []).findIndex((o) => o.correct === true);
      // Move the correct option to a stem-derived position, not always first.
      const target =
        rawCorrect >= 0 && rawOptions.length > 1
          ? stemHash(raw.stem ?? "") % rawOptions.length
          : 0;
      const offset =
        rawCorrect >= 0 && rawOptions.length > 1
          ? (rawCorrect - target + rawOptions.length) % rawOptions.length
          : 0;
      const rotated = rotateOptions(rawOptions, offset);
      body = { options: rotated.items };
      answer = { correctIndex: rawCorrect >= 0 ? rotated.remap(rawCorrect) : rawCorrect };
      break;
    }
    case "multi_choice": {
      const rawOptions = (raw.options ?? []).map((o) => o.text);
      const rawCorrect = (raw.options ?? [])
        .map((o, i) => (o.correct === true ? i : -1))
        .filter((i) => i >= 0);
      const rotated = rotateOptions(rawOptions, stemHash(raw.stem ?? ""));
      body = { options: rotated.items };
      answer = { correctIndices: rawCorrect.map((i) => rotated.remap(i)) };
      break;
    }
    case "fill_blank": {
      body = {
        prompt: raw.prompt ?? "",
        accepted: (raw.blanks ?? []).map((b) => b.accepted ?? []),
      };
      answer = { values: (raw.blanks ?? []).map((b) => b.accepted?.[0] ?? "") };
      break;
    }
    case "ordering": {
      body = { items: raw.items ?? [] };
      answer = { order: raw.order ?? [] };
      break;
    }
    case "categorise": {
      body = { items: raw.items ?? [], buckets: raw.buckets ?? [] };
      answer = { bucketByItem: raw.bucketByItem ?? [] };
      break;
    }
    default:
      return { error: `Unknown question type "${String(raw.type)}".` };
  }

  const problems = validateQuestion(raw.type, body, answer);
  if (problems.length > 0) return { error: problems.join(" ") };

  if (!raw.stem || raw.stem.trim().length < 10) {
    return { error: "The question stem is missing or too short." };
  }
  if (!raw.explanation || raw.explanation.trim().length < 10) {
    return { error: "The explanation is missing or too short." };
  }

  // A sanity check that grading agrees with itself: a correct answer must grade
  // correct. This catches a model that writes an answer its own body contradicts.
  const answered = answerForGrading(raw, body, answer);
  const graded = gradeResponse(raw.type, body, answer, answered);
  if (!graded.correct) {
    return { error: "The question's own answer did not grade as correct." };
  }

  return {
    type: raw.type,
    stem: raw.stem.trim(),
    body,
    answer,
    explanation: raw.explanation.trim(),
    teachback: raw.teachback?.trim() || null,
    difficulty,
    citation: { quote: raw.quote.trim(), page: raw.page ?? null },
  };
}

/** Build the response a correct learner would give, for the self check. */
function answerForGrading(
  raw: RawQuestion,
  body: QuestionBody,
  answer: QuestionAnswer,
): Parameters<typeof gradeResponse>[3] {
  switch (raw.type) {
    case "single_choice":
      return { index: (answer as { correctIndex: number }).correctIndex };
    case "multi_choice":
      return { indices: (answer as { correctIndices: number[] }).correctIndices };
    case "fill_blank":
      return {
        values: (body as { accepted: string[][] }).accepted.map((a) => a[0] ?? ""),
      };
    case "ordering":
      return { order: (answer as { order: number[] }).order };
    case "categorise":
      return {
        bucketByItem: (answer as { bucketByItem: number[] }).bucketByItem,
      };
    default:
      return {};
  }
}

export interface GenerateText {
  (prompt: string, schema: Record<string, unknown>): Promise<
    | { ok: true; data: unknown; promptTokens: number; outputTokens: number }
    | { ok: false; reason: string }
  >;
}

export interface BuildCourseInput {
  sourceText: string;
  programmeName: string;
  topicCount: number;
  questionsPerTopic: number;
  /**
   * How many of each type per topic, when the mix matters more than the total.
   *
   * The learner app can only serve single choice today, so a course needs enough
   * of those to fill a DailyChallenge of eight. Splitting the total evenly gave three. This
   * lets a caller ask for nine single choice and three fill the blank in the same
   * number of calls, which is both better content and fewer requests.
   */
  countByType?: Partial<Record<QuestionType, number>>;
  types: QuestionType[];
  generate: GenerateText;
}

export interface BuildCourseResult {
  ok: boolean;
  topics: GeneratedTopic[];
  items: Array<MappedQuestion & { topicTitle: string }>;
  rejected: RejectedItem[];
  promptTokens: number;
  outputTokens: number;
  failure?: string;
}

const TOPIC_SCHEMA = {
  type: "object",
  properties: {
    topics: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          summary: { type: "string" },
          quote: { type: "string" },
        },
        required: ["title", "summary", "quote"],
      },
    },
  },
  required: ["topics"],
} as const;

/**
 * One schema per type, rather than one schema with every optional branch.
 *
 * The single big schema was a failure: with twelve optional properties and a long
 * source text, the model returned question objects with no options at all, which is
 * valid against a schema that does not require them. A per-type schema can require
 * exactly the fields that type needs, so a half formed question cannot be returned
 * in the first place.
 */
export function schemaForType(type: QuestionType): Record<string, unknown> {
  const base = {
    type: { type: "string", enum: [type] },
    stem: { type: "string" },
    explanation: { type: "string" },
    teachback: { type: "string" },
    difficulty: { type: "integer" },
    quote: { type: "string" },
    page: { type: "integer" },
  };

  const baseRequired = ["type", "stem", "explanation", "difficulty", "quote"];

  const choice = {
    type: "object",
    properties: {
      ...base,
      options: {
        type: "array",
        items: {
          type: "object",
          properties: {
            text: { type: "string" },
            correct: { type: "boolean" },
          },
          required: ["text", "correct"],
        },
      },
    },
    required: [...baseRequired, "options"],
  };

  const byType: Record<QuestionType, Record<string, unknown>> = {
    single_choice: choice,
    multi_choice: choice,
    fill_blank: {
      type: "object",
      properties: {
        ...base,
        prompt: { type: "string" },
        blanks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              accepted: { type: "array", items: { type: "string" } },
            },
            required: ["accepted"],
          },
        },
      },
      required: [...baseRequired, "prompt", "blanks"],
    },
    ordering: {
      type: "object",
      properties: {
        ...base,
        items: { type: "array", items: { type: "string" } },
        order: { type: "array", items: { type: "integer" } },
      },
      required: [...baseRequired, "items", "order"],
    },
    categorise: {
      type: "object",
      properties: {
        ...base,
        items: { type: "array", items: { type: "string" } },
        buckets: { type: "array", items: { type: "string" } },
        bucketByItem: { type: "array", items: { type: "integer" } },
      },
      required: [...baseRequired, "items", "buckets", "bucketByItem"],
    },
    fill_blank_drag: {
      type: "object",
      properties: {
        ...base,
        prompt: { type: "string" },
        blanks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              accepted: { type: "array", items: { type: "string" } },
              dragTargetId: { type: "string" },
            },
            required: ["accepted", "dragTargetId"],
          },
        },
        dragSources: {
          type: "array",
          items: { type: "string" },
        },
      },
      required: [...baseRequired, "prompt", "blanks", "dragSources"],
    },
    ordering_drag: {
      type: "object",
      properties: {
        ...base,
        items: { type: "array", items: { type: "string" } },
        order: { type: "array", items: { type: "integer" } },
        dragSourceIds: {
          type: "array",
          items: { type: "string" },
        },
      },
      required: [...baseRequired, "items", "order", "dragSourceIds"],
    },
    matching: {
      type: "object",
      properties: {
        ...base,
        items: { type: "array", items: { type: "string" } },
        buckets: { type: "array", items: { type: "string" } },
        matches: {
          type: "array",
          items: {
            type: "object",
            properties: {
              itemId: { type: "string" },
              bucketId: { type: "string" },
            },
            required: ["itemId", "bucketId"],
          },
        },
      },
      required: [...baseRequired, "items", "buckets", "matches"],
    },
  };

  return {
    type: "object",
    properties: { questions: { type: "array", items: byType[type] } },
    required: ["questions"],
  };
}

/** Shared wording, so both prompts carry the same constraints. */
const HOUSE_RULES = [
  "Write in British English.",
  "Use short sentences and plain words that survive translation into Arabic.",
  "No idioms, no metaphor, no marketing language.",
  "Do not invent facts. Every claim must come from the text provided.",
].join(" ");

export function buildTopicsPrompt(input: {
  sourceText: string;
  programmeName: string;
  topicCount: number;
}): string {
  return [
    `You are designing a short workplace training programme called "${input.programmeName}".`,
    `Read the text and identify the ${input.topicCount} most important, distinct topics.`,
    "Each topic must be a practical skill a shop floor worker performs, not a heading from the document.",
    "For each topic give a title of at most six words, a one sentence summary, and a short quote copied exactly from the text that supports it.",
    HOUSE_RULES,
    "",
    "TEXT:",
    input.sourceText,
  ].join("\n");
}

/**
 * A prompt for one type only.
 *
 * Asking for several types at once is what produced questions with no options: the
 * instructions for five shapes diluted each one. One type per call, with its own
 * rules, is longer in total and far more reliable.
 */
export function buildTypePrompt(input: {
  topicTitle: string;
  topicSummary: string;
  sourceText: string;
  count: number;
  type: QuestionType;
}): string {
  const rules: Record<QuestionType, string[]> = {
    single_choice: [
      "Provide 3 or 4 options.",
      "Set correct: true on exactly one option and correct: false on the rest.",
      "The wrong options must be plausible, not obviously silly.",
    ],
    multi_choice: [
      "Provide 4 or 5 options.",
      "Set correct: true on at least two of them and correct: false on the rest.",
    ],
    fill_blank: [
      "The prompt must contain one {{1}}, {{2}} placeholder for each blank, numbered from 1.",
      "Provide one entry in blanks for every placeholder, in order.",
      "Each blank lists at least one accepted answer, with several accepted spellings where they are reasonable.",
      "Use blanks for a word or short phrase, not a whole sentence.",
    ],
    ordering: [
      "Provide 3 to 5 items.",
      "The order array must contain every position from 0 to one less than the item count, each exactly once.",
      "The items must have one correct sequence that the text supports.",
    ],
    categorise: [
      "Provide 3 to 6 items and 2 or 3 buckets.",
      "bucketByItem gives the bucket position for each item, in item order.",
      "Every bucket must be used at least once.",
    ],
    fill_blank_drag: [
      "The prompt must contain one {{1}}, {{2}} placeholder for each blank, numbered from 1.",
      "Provide one entry in blanks for every placeholder, in order.",
      "Each blank lists at least one accepted answer, with several accepted spellings where they are reasonable.",
      "Use blanks for a word or short phrase, not a whole sentence.",
      "dragSources lists the draggable options the learner can drag into each blank's dragTargetId.",
    ],
    ordering_drag: [
      "Provide 3 to 5 items.",
      "The order array must contain every position from 0 to one less than the item count, each exactly once.",
      "The items must have one correct sequence that the text supports.",
      "dragSourceIds lists the ids of draggable items in the order they are initially presented.",
    ],
    matching: [
      "Provide 3 to 6 items and 2 or 3 buckets.",
      "matches pairs each itemId with a bucketId.",
      "Every item must be matched to exactly one bucket.",
      "Every bucket must be used at least once.",
    ],
  };

  return [
    `Write ${input.count} ${input.type.replace("_", " ")} questions about "${input.topicTitle}".`,
    `What the topic covers: ${input.topicSummary}`,
    "",
    "Rules for every question:",
    "- stem is the question text, at most 25 words.",
    "- explanation says why the right answer is right, at most 30 words.",
    "- teachback is a short hint for someone who got it wrong, at most 20 words.",
    "- difficulty is 1 (easy), 2 (medium) or 3 (hard). Include a spread.",
    "- quote is a sentence copied exactly from the text below that supports the answer. Copy it word for word.",
    "- page is the page number the quote is on, or 0 if unknown.",
    "",
    `Rules for this question type:`,
    ...rules[input.type].map((r) => `- ${r}`),
    HOUSE_RULES,
    "",
    "TEXT:",
    input.sourceText,
  ].join("\n");
}

export async function buildCourse(input: BuildCourseInput): Promise<BuildCourseResult> {
  const result: BuildCourseResult = {
    ok: false,
    topics: [],
    items: [],
    rejected: [],
    promptTokens: 0,
    outputTokens: 0,
  };

  const topicsReply = await input.generate(
    buildTopicsPrompt(input),
    TOPIC_SCHEMA as unknown as Record<string, unknown>,
  );
  if (!topicsReply.ok) {
    return { ...result, failure: topicsReply.reason };
  }
  result.promptTokens += topicsReply.promptTokens;
  result.outputTokens += topicsReply.outputTokens;

  const rawTopics = (topicsReply.data as { topics?: GeneratedTopic[] }).topics ?? [];
  const topics = rawTopics
    .filter((t) => t && typeof t.title === "string" && t.title.trim() !== "")
    .slice(0, input.topicCount);

  if (topics.length === 0) {
    return { ...result, failure: "The model did not find any topics in that document." };
  }
  result.topics = topics;

  // Share the requested items across the requested types, so a caller asking for
  // four questions and two types gets two of each rather than four of each.
  const perType = Math.max(1, Math.round(input.questionsPerTopic / input.types.length));

  for (const topic of topics) {
    for (const type of input.types) {
      const count = input.countByType?.[type] ?? perType;
      if (count <= 0) continue;

      const reply = await input.generate(
        buildTypePrompt({
          topicTitle: topic.title,
          topicSummary: topic.summary,
          sourceText: input.sourceText,
          count,
          type,
        }),
        schemaForType(type),
      );

      if (!reply.ok) {
        result.rejected.push({
          stem: `All ${type} questions for "${topic.title}"`,
          reason: reply.reason,
        });
        continue;
      }
      result.promptTokens += reply.promptTokens;
      result.outputTokens += reply.outputTokens;

      const rawQuestions = (reply.data as { questions?: RawQuestion[] }).questions ?? [];
      for (const raw of rawQuestions) {
        // The call was for one type, so trust the call over a field the model may
        // have filled in wrongly.
        const mapped = mapQuestion({ ...raw, type });
        if ("error" in mapped) {
          result.rejected.push({ stem: raw?.stem ?? "(no stem)", reason: mapped.error });
          continue;
        }
        if (!quoteAppearsInSource(mapped.citation.quote, input.sourceText)) {
          result.rejected.push({
            stem: mapped.stem,
            reason:
              "The supporting quote is not in the document, so the question cannot be trusted.",
          });
          continue;
        }
        result.items.push({ ...mapped, topicTitle: topic.title });
      }
    }
  }

  result.ok = result.items.length > 0;
  if (!result.ok) {
    return {
      ...result,
      failure:
        result.rejected[0]?.reason ??
        "No usable questions were produced from that document.",
    };
  }
  return result;
}
