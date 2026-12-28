import { NextResponse } from "next/server";

import { guard } from "../../../../lib/auth/admin.ts";
import {
  lintProgramme,
  type LintMission,
  type LintQuestion,
} from "../../../../lib/domain/linter.ts";
import { canPublishProgramme } from "../../../../lib/domain/permissions.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";

/**
 * Publish a programme, 3.5 and 3.2.1.
 *
 * Two gates, and both must pass:
 *   1. The linter must report no errors, because publishing broken content is
 *      the competitor's most visible weakness.
 *   2. Where a second admin exists, the programme cannot be published by the
 *      person who last edited it, so a second pair of eyes is on the content.
 */
export async function POST(request: Request): Promise<NextResponse> {
  let body: { programmeId?: unknown };
  try {
    body = (await request.json()) as { programmeId?: unknown };
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const programmeId =
    typeof body.programmeId === "string" ? body.programmeId : null;
  if (!programmeId) {
    return NextResponse.json({ error: "A programme is required" }, { status: 400 });
  }

  const service = createServiceClient();

  const { data: programme } = await service
    .from("programmes")
    .select("id, name, owner_org_id, DailyChallenge_size, length_days, visibility, version")
    .eq("id", programmeId)
    .maybeSingle();

  if (!programme) {
    return NextResponse.json({ error: "That programme does not exist" }, { status: 404 });
  }

  const access = await guard("publish_question", {
    orgId: (programme.owner_org_id as string | null) ?? "",
  });
  if (!access.ok || !access.admin) {
    return NextResponse.json(
      { error: access.admin ? "Not permitted to publish this programme" : "Not signed in" },
      { status: access.admin ? 403 : 401 },
    );
  }

  // Load everything the linter needs.
  const [{ data: questions }, { data: topics }, { data: missions }, { data: admins }] =
    await Promise.all([
      service
        .from("questions")
        .select("id, topic_id, stem, options, correct_index, explanation, teach_first, difficulty")
        .eq("programme_id", programmeId),
      service.from("topics").select("id, name").eq("programme_id", programmeId),
      service
        .from("missions")
        .select("id, topic_id, title, brief, done_criteria, evidence_type, window_hours, suggested_minutes")
        .eq("programme_id", programmeId),
      service.from("admins").select("id").eq("status", "active"),
    ]);

  const lintQuestions: LintQuestion[] = (questions ?? []).map((q) => ({
    id: q.id as string,
    topicId: q.topic_id as string,
    stem: q.stem as string,
    options: Array.isArray(q.options) ? (q.options as string[]) : [],
    correctIndex: q.correct_index as number,
    explanation: (q.explanation as string) ?? "",
    teachFirst: Boolean(q.teach_first),
    difficulty: q.difficulty === 1 || q.difficulty === 3 ? q.difficulty : 2,
  }));

  const lintMissions: LintMission[] = (missions ?? []).map((m) => ({
    id: m.id as string,
    topicId: m.topic_id as string,
    title: m.title as string,
    brief: m.brief as string,
    doneCriteria: m.done_criteria as string,
    evidenceType: m.evidence_type as string | null,
    windowHours: m.window_hours as number,
    suggestedMinutes: m.suggested_minutes as number | null,
  }));

  const lint = lintProgramme({
    id: programmeId,
    DailyChallengeSize: programme.DailyChallenge_size as number,
    lengthDays: programme.length_days as number,
    topics: topics ?? [],
    questions: lintQuestions,
    missions: lintMissions,
  });

  if (!lint.ok) {
    return NextResponse.json(
      {
        status: "blocked",
        errors: lint.errors.map((e) => e.message),
        message: "The linter blocks publishing. Fix the errors first.",
      },
      { status: 422 },
    );
  }

  // 3.2.1: a second pair of eyes, where a second admin exists.
  const { data: lastEdit } = await service
    .from("audit_log")
    .select("actor_id")
    .eq("entity", "programme")
    .eq("entity_ref", programmeId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const otherAdminCount = (admins ?? []).filter(
    (a) => a.id !== access.admin!.adminId,
  ).length;

  const publishCheck = canPublishProgramme({
    actor: {
      role: access.admin.role,
      grantedOrgIds: access.admin.grantedOrgIds,
    },
    lastAuthorId: (lastEdit?.actor_id as string | null) ?? null,
    actorId: access.admin.adminId,
    otherAdminCount,
    orgId: (programme.owner_org_id as string | null) ?? undefined,
  });

  if (!publishCheck.allowed) {
    return NextResponse.json(
      { status: "blocked", message: publishCheck.reason },
      { status: 403 },
    );
  }

  const { error: updateError } = await service
    .from("programmes")
    .update({ status: "published", version: (programme.version as number) + 1 })
    .eq("id", programmeId);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  await service.from("programme_reviews").upsert(
    {
      programme_id: programmeId,
      programme_version: (programme.version as number) + 1,
      reviewer_id: access.admin.adminId,
      checklist: { lint: "passed", published_at: new Date().toISOString() },
      self_review: (lastEdit?.actor_id as string | null) === access.admin.adminId,
      last_authoring_edit_at: new Date().toISOString(),
    },
    { onConflict: "programme_id,programme_version" },
  );

  await service.from("audit_log").insert({
    actor_id: access.admin.adminId,
    actor_role: access.admin.role,
    action: "programme.published",
    entity: "programme",
    entity_ref: programmeId,
    detail: { warnings: lint.warnings.length },
  });

  return NextResponse.json({
    status: "published",
    warnings: lint.warnings.map((w) => w.message),
  });
}

export const dynamic = "force-dynamic";

