/**
 * The one place that talks to Gemini.
 *
 * Written against the REST API rather than an SDK, so the project gains no vendor
 * dependency for one call shape. Everything a caller needs to judge cost and
 * failure is returned: token usage, the model that answered, and a plain reason
 * when it did not.
 *
 * The model is configuration, not a constant. Google retires model names for new
 * accounts at short notice, and this code already hit that once: gemini-2.5-flash
 * returned 404 telling us to use gemini-3.5-flash-lite.
 */

export interface GenerationRequest {
  prompt: string;
  /** JSON Schema the reply must satisfy. */
  schema: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface GenerationResult<T> {
  data: T;
  model: string;
  promptTokens: number;
  outputTokens: number;
}

export type GenerationOutcome<T> =
  | { ok: true; result: GenerationResult<T> }
  | { ok: false; reason: string; retryable: boolean };

/** Default model, overridable so a retirement does not need a code change. */
export function geminiModel(): string {
  return process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
}

function apiKey(): string | null {
  const key = process.env.GOOGLE_API_KEY;
  return key && key.trim().length > 0 ? key.trim() : null;
}

export function isConfigured(): boolean {
  return apiKey() !== null;
}

/**
 * How much hidden reasoning the model may spend.
 *
 * Gemini 3 spends reasoning tokens from the same budget as the reply. Left alone
 * it used 4080 tokens on two short questions, hit MAX_TOKENS, and returned JSON that
 * was cut off mid object. That looked like a model that could not follow a schema
 * when the real fault was budget. A small budget fixes it: same questions, a fifth
 * of the tokens, complete JSON.
 *
 * Zero is rejected by this model, so the floor is 1.
 */
export function thinkingBudget(): number {
  const raw = Number(process.env.GEMINI_THINKING_BUDGET ?? "128");
  if (!Number.isFinite(raw)) return 128;
  return Math.max(1, Math.min(2048, Math.round(raw)));
}

export async function generateJson<T>(
  request: GenerationRequest,
): Promise<GenerationOutcome<T>> {
  const key = apiKey();
  if (!key) {
    return {
      ok: false,
      reason:
        "No model key is configured, so nothing can be generated. Add GOOGLE_API_KEY.",
      retryable: false,
    };
  }

  const model = geminiModel();
  const timeoutMs = request.timeoutMs ?? 90_000;

  const buildBody = (withThinking: boolean): string =>
    JSON.stringify({
      contents: [{ parts: [{ text: request.prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: request.schema,
        temperature: request.temperature ?? 0.3,
        maxOutputTokens: request.maxOutputTokens ?? 8192,
        ...(withThinking ? { thinkingConfig: { thinkingBudget: thinkingBudget() } } : {}),
      },
    });

  let useThinking = true;

  // One retry, only for the cases where a retry can help.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: buildBody(useThinking),
          signal: controller.signal,
        },
      );

      if (!response.ok) {
        const detail = await response.text();

        // Not every model accepts the thinking setting. Fall back once, rather
        // than failing a run over a tuning knob.
        if (response.status === 400 && useThinking && /thinking/i.test(detail)) {
          useThinking = false;
          continue;
        }

        const retryable = response.status === 429 || response.status >= 500;
        if (retryable && attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          continue;
        }
        return {
          ok: false,
          retryable,
          reason: `The model refused the request (${response.status}). ${summarise(detail)}`,
        };
      }

      const payload = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
        };
      };

      const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        return {
          ok: false,
          retryable: false,
          reason: "The model returned nothing. Try again, or with a shorter document.",
        };
      }

      let data: T;
      try {
        data = JSON.parse(text) as T;
      } catch {
        return {
          ok: false,
          retryable: false,
          reason: "The model returned text that was not valid JSON.",
        };
      }

      return {
        ok: true,
        result: {
          data,
          model,
          promptTokens: payload.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: payload.usageMetadata?.candidatesTokenCount ?? 0,
        },
      };
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      return {
        ok: false,
        retryable: true,
        reason: aborted
          ? "The model took too long to answer. Try a shorter document."
          : "Could not reach the model. Check the connection and try again.",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, retryable: true, reason: "The model did not answer." };
}

/** Keep an upstream error short enough to show a person. */
function summarise(detail: string): string {
  try {
    const parsed = JSON.parse(detail) as { error?: { message?: string } };
    const message = parsed.error?.message;
    if (message) return message.slice(0, 240);
  } catch {
    // Not JSON, fall through.
  }
  return detail.slice(0, 240);
}
