/**
 * Offline queue for DailyChallenge answers and completions.
 *
 * Frontline staff often work with no signal. Answers are saved in localStorage
 * and sent when the connection returns. Replay is safe because the answer
 * endpoint is idempotent and the completion endpoint is keyed so it cannot
 * double-award.
 */

const ANSWERS_KEY = "levelup.pending.answers";
const COMPLETES_KEY = "levelup.pending.completes";

export interface PendingAnswer {
  DailyChallengeId: string;
  questionId: string;
  /** Type-specific response, matches the answer endpoint. */
  response: unknown;
  confidence: string;
  cardShown: boolean;
}

export interface PendingComplete {
  DailyChallengeId: string;
  durationMs: number;
}

function read<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function write<T>(key: string, list: T[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Storage can be full or blocked; the app keeps working online.
  }
}

export function enqueueAnswer(answer: PendingAnswer): void {
  const list = read<PendingAnswer>(ANSWERS_KEY);
  if (
    !list.some(
      (a) => a.DailyChallengeId === answer.DailyChallengeId && a.questionId === answer.questionId,
    )
  ) {
    list.push(answer);
  }
  write(ANSWERS_KEY, list);
}

export function enqueueComplete(complete: PendingComplete): void {
  const list = read<PendingComplete>(COMPLETES_KEY);
  if (!list.some((c) => c.DailyChallengeId === complete.DailyChallengeId)) list.push(complete);
  write(COMPLETES_KEY, list);
}

/** Send everything waiting, in order: answers first, then completions. */
export async function flushOfflineQueue(): Promise<void> {
  if (typeof window === "undefined") return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  let answers = read<PendingAnswer>(ANSWERS_KEY);
  while (answers.length > 0) {
    const answer = answers[0]!;
    try {
      const res = await fetch("/api/daily-challenge/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(answer),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status >= 500) return;
      }
      answers = answers.slice(1);
      write(ANSWERS_KEY, answers);
    } catch {
      return;
    }
  }

  let completes = read<PendingComplete>(COMPLETES_KEY);
  while (completes.length > 0) {
    const complete = completes[0]!;
    try {
      const res = await fetch("/api/daily-challenge/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(complete),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status >= 500) return;
      }
      completes = completes.slice(1);
      write(COMPLETES_KEY, completes);
    } catch {
      return;
    }
  }
}
