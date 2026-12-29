/**
 * Question types, 5.4 extended.
 *
 * A question is a type, a body and an answer. This module is the single place that
 * knows what each type means: how to grade a response, and what a valid question
 * looks like. The learner app renders from it, the authoring screen validates with
 * it, and the AI builder generates into it.
 *
 * Two rules hold for every type:
 *
 *   Grading is all or nothing. The DailyChallenge engine promotes an item up a rung on a
 *   binary correct or incorrect, and partial credit has no defined effect on that
 *   (5.2). A type that needs partial credit is a change to the scheduler, not a
 *   scoring detail.
 *
 *   No type depends on dragging. Every ordering and categorising interaction must
 *   be completable by tapping, because the app runs at 360 px on a phone, often
 *   one handed, and WCAG 2.2 requires a single pointer alternative to any drag.
 */

export type QuestionType =
  | "single_choice"
  | "multi_choice"
  | "fill_blank"
  | "ordering"
  | "categorise"
  | "fill_blank_drag"
  | "ordering_drag"
  | "matching";

export const QUESTION_TYPES: readonly QuestionType[] = [
  "single_choice",
  "multi_choice",
  "fill_blank",
  "ordering",
  "categorise",
  "fill_blank_drag",
  "ordering_drag",
  "matching"
] as const;

/** Single choice: the original MCQ. `correctIndex` points into `options`. */
export interface SingleChoiceBody {
  options: string[];
}
export interface SingleChoiceAnswer {
  correctIndex: number;
}

/** Multi select: every correct option, nothing else. */
export interface MultiChoiceBody {
  options: string[];
}
export interface MultiChoiceAnswer {
  correctIndices: number[];
}

/**
 * Fill the blank: the prompt carries `{{1}}`, `{{2}}` placeholders and each blank
 * lists the answers that count as correct. Several accepted spellings matter more
 * here than anywhere else, because the learner is typing on a phone.
 */
export interface FillBlankBody {
  prompt: string;
  /** Accepted answers per blank, in order. An empty array is invalid. */
  accepted: string[][];
  /** Word bank for the tap-to-fill interaction; each chip is one word. */
  choices?: string[];
}
export interface FillBlankAnswer {
  /** One chosen string per blank, in order. */
  values: string[];
}

/** Ordering: put `items` into `order`, where order is a list of original indices. */
export interface OrderingBody {
  items: string[];
  /** The label shown above the list, for example "Put the steps in order". */
  instruction?: string;
}
export interface OrderingAnswer {
  order: number[];
}

/** Categorise: place each item into one bucket. */
export interface CategoriseBody {
  items: string[];
  buckets: string[];
  instruction?: string;
}
export interface CategoriseAnswer {
  /** Bucket index per item, in item order. */
  bucketByItem: number[];
}

/**
 * Matching: pair each item with a bucket. Same data shape as categorise, but
 * the answer is expressed as explicit item→bucket pairs rather than a per-item
 * bucket index. Keeps the tap fallback: tapping an item then a bucket makes
 * the pair without any dragging.
 */
export interface MatchingBody {
  items: string[];
  buckets: string[];
  instruction?: string;
}
export interface MatchingAnswer {
  /** One pair per item, in item order. */
  matches: { itemId: string; bucketId: string }[];
}

export type QuestionBody =
  | SingleChoiceBody
  | MultiChoiceBody
  | FillBlankBody
  | OrderingBody
  | CategoriseBody
  | MatchingBody;

export type QuestionAnswer =
  | SingleChoiceAnswer
  | MultiChoiceAnswer
  | FillBlankAnswer
  | OrderingAnswer
  | CategoriseAnswer
  | MatchingAnswer;

/**
 * A learner's response, in the shape the UI produces.
 *
 * `index` for a tapped option, `indices` for several, `values` for typed blanks,
 * `order` for a sequence, `bucketByItem` for placements.
 */
export interface Response {
  index?: number;
  indices?: number[];
  values?: string[];
  order?: number[];
  bucketByItem?: number[];
  /** Source index for drag operations. */
  dragSource?: number;
  /** Target index for drag operations. */
  dragTarget?: number;
  /** Item→bucket pairs for matching questions. */
  matches?: { itemId: string; bucketId: string }[];
}

export interface GradeResult {
  correct: boolean;
  /**
   * The right answer, ready to show. Kept as text rather than an index so the
   * reveal cannot drift, which is the defect that once named the wrong option.
   */
  correctText: string;
  /** What the learner gave, for a mirror in the feedback. */
  givenText: string;
}

/**
 * Normalise a typed answer.
 *
 * Phone keyboards add spaces, autocorrect changes case, and British and American
 * spellings differ. A learner who types "rotat" or "Rotate " has the right idea,
 * so the comparison is forgiving on form and strict on meaning.
 */
export function normaliseTyped(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    // Trailing punctuation is almost always the keyboard, not a different answer.
    .replace(/[.;:,!?]+$/g, "")
    .replace(/^(the|a|an)\s+/, "");
}

function sameIndexSet(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...new Set(a)].sort((x, y) => x - y);
  const right = [...new Set(b)].sort((x, y) => x - y);
  return left.every((value, i) => value === right[i]);
}

/**
 * Grade one response against one question.
 *
 * Returns the correct answer as text in every case, including when the learner is
 * right, because the screen shows it either way.
 */
export function gradeResponse(
  type: QuestionType,
  body: QuestionBody,
  answer: QuestionAnswer,
  response: Response,
): GradeResult {
  switch (type) {
    case "single_choice": {
      const b = body as SingleChoiceBody;
      const a = answer as SingleChoiceAnswer;
      const correct = response.index === a.correctIndex;
      return {
        correct,
        correctText: b.options[a.correctIndex] ?? "",
        givenText: response.index === undefined ? "" : (b.options[response.index] ?? ""),
      };
    }

    case "multi_choice": {
      const b = body as MultiChoiceBody;
      const a = answer as MultiChoiceAnswer;
      const given = response.indices ?? [];
      const correct = sameIndexSet(given, a.correctIndices);
      return {
        correct,
        correctText: a.correctIndices
          .map((i) => b.options[i] ?? "")
          .filter(Boolean)
          .join(", "),
        givenText: given
          .map((i) => b.options[i] ?? "")
          .filter(Boolean)
          .join(", "),
      };
    }

    case "fill_blank": {
      const b = body as FillBlankBody;
      const given = (response.values ?? []).map(normaliseTyped);
      const correct = b.accepted.every((options, i) =>
        options.some((option) => normaliseTyped(option) === given[i]),
      );
      return {
        correct,
        // The first accepted answer is the one shown, so a reveal is never one of
        // the alternatives.
        correctText: b.accepted.map((options) => options[0] ?? "").join(", "),
        givenText: (response.values ?? []).join(", "),
      };
    }

    case "ordering": {
      const b = body as OrderingBody;
      const a = answer as OrderingAnswer;
      const given = response.order ?? [];
      const correct =
        given.length === a.order.length && given.every((v, i) => v === a.order[i]);
      return {
        correct,
        correctText: a.order.map((i) => b.items[i] ?? "").join(", then "),
        givenText: given.map((i) => b.items[i] ?? "").join(", then "),
      };
    }

    case "categorise": {
      const b = body as CategoriseBody;
      const a = answer as CategoriseAnswer;
      const given = response.bucketByItem ?? [];
      const correct =
        given.length === a.bucketByItem.length &&
        given.every((bucket, i) => bucket === a.bucketByItem[i]);
      return {
        correct,
        correctText: b.items
          .map((item, i) => `${item} goes in ${b.buckets[a.bucketByItem[i] ?? 0] ?? ""}`)
          .join("; "),
        givenText: b.items
          .map((item, i) => `${item} goes in ${b.buckets[given[i] ?? -1] ?? "nothing"}`)
          .join("; "),
      };
    }

    case "fill_blank_drag": {
      const b = body as FillBlankBody;
      const given = (response.values ?? []).map((v, i) => v);
      const correct = b.accepted.every((options, i) => {
        const givenValue = given[i] ?? "";
        return options.some((option) => normaliseTyped(option) === normaliseTyped(givenValue));
      });
      return {
        correct,
        correctText: b.accepted.map((options) => options[0] ?? "").join(", "),
        givenText: given.join(", "),
      };
    }

    case "ordering_drag": {
      const b = body as OrderingBody;
      const a = answer as OrderingAnswer;
      const given = response.order ?? [];
      const correct =
        given.length === a.order.length && given.every((v, i) => v === a.order[i]);
      return {
        correct,
        correctText: a.order.map((i) => b.items[i] ?? "").join(", then "),
        givenText: given.map((i) => b.items[i] ?? "").join(", then "),
      };
    }

    case "matching": {
      const b = body as MatchingBody;
      const a = answer as MatchingAnswer;
      const given = response.matches ?? [];
      const correct =
        given.length === a.matches.length &&
        given.every((m) =>
          a.matches.some((bm) => bm.itemId === m.itemId && bm.bucketId === m.bucketId)
        );
      return {
        correct,
        correctText: a.matches.map((m) => `${m.itemId} → ${m.bucketId}`).join("; "),
        givenText: given.map((m) => `${m.itemId} → ${m.bucketId}`).join("; "),
      };
    }

    default: {
      const _exhaustiveCheck: never = type;
      return { correct: false, correctText: "", givenText: "" };
    }
  }
}

/**
 * Is this a well formed question of its type?
 *
 * Used by the authoring screen, by the linter, and by the AI builder before it
 * stores anything. It returns every problem, not the first, because an author
 * fixing a generated question wants the whole list.
 */
export function validateQuestion(
  type: QuestionType,
  body: unknown,
  answer: unknown,
): string[] {
  const errors: string[] = [];

  const asObject = (value: unknown): Record<string, unknown> | null =>
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;

  const b = asObject(body);
  const a = asObject(answer);
  if (!b) errors.push("The question body is missing or not an object.");
  if (!a) errors.push("The answer is missing or not an object.");
  if (!b || !a) return errors;

  const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  const numbers = (value: unknown): number[] =>
    Array.isArray(value) ? value.filter((v): v is number => typeof v === "number") : [];

  switch (type) {
    case "single_choice": {
      const options = strings(b.options);
      if (options.length < 2 || options.length > 5) {
        errors.push("A single choice question needs between two and five options.");
      }
      if (options.some((o) => o.trim() === "")) errors.push("An option is empty.");
      if (new Set(options.map((o) => o.trim().toLowerCase())).size !== options.length) {
        errors.push("Two options are the same.");
      }
      const index = a.correctIndex;
      if (typeof index !== "number" || index < 0 || index >= options.length) {
        errors.push("The correct option is not one of the options.");
      }
      break;
    }

    case "multi_choice": {
      const options = strings(b.options);
      if (options.length < 2 || options.length > 6) {
        errors.push("A multi select question needs between two and six options.");
      }
      const indices = numbers(a.correctIndices);
      if (indices.length < 2) {
        errors.push("A multi select question needs at least two correct options.");
      }
      if (indices.some((i) => i < 0 || i >= options.length)) {
        errors.push("A correct option is not one of the options.");
      }
      if (new Set(indices).size !== indices.length) {
        errors.push("The same option is marked correct twice.");
      }
      if (indices.length >= options.length) {
        errors.push("Every option cannot be correct, or the question asks nothing.");
      }
      break;
    }

    case "fill_blank": {
      const prompt = typeof b.prompt === "string" ? b.prompt : "";
      const accepted = Array.isArray(b.accepted) ? b.accepted : [];
      const placeholders = (prompt.match(/\{\{\d+\}\}/g) ?? []).length;
      if (placeholders === 0) {
        errors.push("A fill the blank question needs at least one {{1}} placeholder.");
      }
      if (accepted.length !== placeholders) {
        errors.push(
          `There are ${placeholders} blanks but ${accepted.length} answer lists.`,
        );
      }
      accepted.forEach((list, i) => {
        const options = strings(list);
        if (options.length === 0) {
          errors.push(`Blank ${i + 1} has no accepted answer.`);
        }
      });
      break;
    }

    case "ordering": {
      const items = strings(b.items);
      if (items.length < 3 || items.length > 6) {
        errors.push("An ordering question needs between three and six items.");
      }
      const order = numbers(a.order);
      if (order.length !== items.length) {
        errors.push("The order does not cover every item.");
      }
      if (new Set(order).size !== order.length) {
        errors.push("The order repeats an item.");
      }
      if (order.some((i) => i < 0 || i >= items.length)) {
        errors.push("The order names an item that does not exist.");
      }
      break;
    }

    case "categorise": {
      const items = strings(b.items);
      const buckets = strings(b.buckets);
      if (items.length < 3 || items.length > 8) {
        errors.push("A categorising question needs between three and eight items.");
      }
      if (buckets.length < 2 || buckets.length > 4) {
        errors.push("A categorising question needs between two and four buckets.");
      }
      const mapping = numbers(a.bucketByItem);
      if (mapping.length !== items.length) {
        errors.push("Every item needs a bucket.");
      }
      if (mapping.some((i) => i < 0 || i >= buckets.length)) {
        errors.push("An item is assigned to a bucket that does not exist.");
      }
      // Every bucket must be used, or the question has a dead option.
      const used = new Set(mapping);
      if (used.size < buckets.length) {
        errors.push("A bucket has no items, so it is dead weight.");
      }
      break;
    }
  }

  return errors;
}

