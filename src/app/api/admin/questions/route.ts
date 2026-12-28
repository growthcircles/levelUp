import { NextResponse } from "next/server";

import { guard } from "../../../../lib/auth/admin.ts";
import {
  lintProgramme,
  type LintQuestion,
} from "../../../../lib/domain/linter.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";

interface Body {
  programmeId?: unknown;
  topicId?: unknown;
  stem?: unknown;
  options?: unknown;
  correctIndex?: unknown;
  explanation?: unknown;
  teachback?: unknown;
  difficulty?: unknown;
  teachFirst?: unknown;
  cardId?: unknown;
  publish?: unknown;
}

function bad(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}

/**
 * Create or replace a question, 3.5 and 5.11.
 *
 * A question may be saved as a draft with gaps. It may only be published once
 * the programme linter passes for it, because 3.5 blocks publishing on an
 * error: a missing explanation, duplicate options, a verbatim answer, or a bank
 * too small to fill a DailyChallenge.
 *
 * The linter runs over the whole programme rather than the single question,
 * because several rules are about the bank as a whole (AC-14, AC-19).
 */
export async function POST(request: Request): Promise<NextResponse> {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return bad("Malformed request");
  }

  const programmeId =
    typeof body.programmeId === "string" ? body.programmeId : null;
  if (!programmeId) return bad("A programme is required");

  const service = createServiceClient();

  // Resolve the organisation so the permission check has a scope (3.3.3).
  const { data: programme } = await service
    .from("programmes")
    .select("id, owner_org_id, DailyChallenge_size, length_days, visibility")
    .eq("id", programmeId)
    .maybeSingle();

  if (!programme) return bad("That programme does not exist");

  // A shared programme has no owning organisation, so an author cannot edit it.
  const orgId = (programme.owner_org_id as string | null) ?? undefined;
  const access = await guard("edit_programme", { orgId: orgId ?? "" });
  if (!access.ok || !access.admin) {
    if (!access.admin) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    return NextResponse.json(
      {
        error:
          "You cannot edit this programme. An author needs an organisation granted to them, and a shared programme is read only.",
      },
      { status: 403 },
    );
  }

  const topicId = typeof body.topicId === "string" ? body.topicId : null;
  const stem = typeof body.stem === "string" ? body.stem.trim() : "";
  const explanation =
    typeof body.explanation === "string" ? body.explanation.trim() : "";
  const options = Array.isArray(body.options)
    ? body.options.filter((o): o is string => typeof o === "string").map((o) => o.trim())
    : [];
  const correctIndex =
    typeof body.correctIndex === "number" && Number.isInteger(body.correctIndex)
      ? body.correctIndex
      : 0;
  const difficulty =
    body.difficulty === 1 || body.difficulty === 3 ? body.difficulty : 2;
  const teachFirst = body.teachFirst === true;
  const cardId = typeof body.cardId === "string" ? body.cardId : null;
  const publish = body.publish === true;

  if (!topicId) return bad("A topic is required");
  if (!stem) return bad("A question needs a stem");

  const { data: existing } = await service
    .from("questions")
    .select("id, status")
    .eq("programme_id", programmeId)
    .eq("stem", stem)
    .maybeSingle();

  const values = {
    programme_id: programmeId,
    topic_id: topicId,
    stem,
    options,
    correct_index: correctIndex,
    explanation,
    teachback: typeof body.teachback === "string" ? body.teachback : null,
    difficulty,
    teach_first: teachFirst,
    card_id: cardId,
    status: publish ? "published" : "draft",
  };

  let questionId: string;

  if (existing) {
    // 5.11: the correct index of a published question used by a live cohort
    // cannot change, because a learner's history is measured against it.
    if (
      existing.status === "published" &&
      publish &&
      correctIndex !== undefined
    ) {
      const { count } = await service
        .from("cohorts")
        .select("id", { count: "exact", head: true })
        .eq("programme_id", programmeId)
        .eq("status", "live");
      if ((count ?? 0) > 0) {
        return NextResponse.json(
          {
            error:
              "This question is published and used by a live cohort. Changing the answer would rewrite history, so a new version is needed instead.",
          },
          { status: 409 },
        );
      }
    }

    const { error } = await service
      .from("questions")
      .update(values)
      .eq("id", existing.id as string);
    if (error) return bad(error.message);
    questionId = existing.id as string;
  } else {
    const { data, error } = await service
      .from("questions")
      .insert(values)
      .select("id")
      .single();
    if (error || !data) return bad(error?.message ?? "Could not save the question");
    questionId = data.id as string;
  }

  // Withhold publishing where the linter objects (3.5).
  if (publish) {
    const { data: allQuestions } = await service
      .from("questions")
      .select("id, topic_id, stem, options, correct_index, explanation, teach_first, difficulty")
      .eq("programme_id", programmeId);

    const { data: topics } = await service
      .from("topics")
      .select("id, name")
      .eq("programme_id", programmeId);

    const { data: missions } = await service
      .from("missions")
      .select("id, topic_id, title, brief, done_criteria, evidence_type, window_hours, suggested_minutes")
      .eq("programme_id", programmeId);

    const questions: LintQuestion[] = (allQuestions ?? []).map((q) => ({
      id: q.id as string,
      topicId: q.topic_id as string,
      stem: q.stem as string,
      options: Array.isArray(q.options) ? (q.options as string[]) : [],
      correctIndex: q.correct_index as number,
      explanation: (q.explanation as string) ?? "",
      teachFirst: Boolean(q.teach_first),
      difficulty: (q.difficulty === 1 || q.difficulty === 3 ? q.difficulty : 2),
    }));

    const result = lintProgramme({
      id: programmeId,
      DailyChallengeSize: programme.DailyChallenge_size as number,
      lengthDays: programme.length_days as number,
      topics: topics ?? [],
      questions,
      missions: (missions ?? []).map((m) => ({
        id: m.id as string,
        topicId: m.topic_id as string,
        title: m.title as string,
        brief: m.brief as string,
        doneCriteria: m.done_criteria as string,
        evidenceType: m.evidence_type as string | null,
        windowHours: m.window_hours as number,
        suggestedMinutes: m.suggested_minutes as number | null,
      })),
    });

    const blocking = result.errors.filter((e) => e.questionId === questionId);
    if (blocking.length > 0) {
      await service
        .from("questions")
        .update({ status: "draft" })
        .eq("id", questionId);
      return NextResponse.json(
        {
          status: "saved_as_draft",
          errors: blocking.map((e) => e.message),
          message:
            "The question was saved but not published, because the linter blocks it.",
        },
        { status: 422 },
      );
    }

    return NextResponse.json({
      status: "published",
      questionId,
      warnings: result.warnings
        .filter((w) => w.questionId === questionId)
        .map((w) => w.message),
    });
  }

  return NextResponse.json({ status: "draft", questionId });
}

export const dynamic = "force-dynamic";

