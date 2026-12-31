import "server-only";

import { createServiceClient } from "../supabase/service.ts";

type Db = ReturnType<typeof createServiceClient>;

/**
 * TRY and SHOW activities, spec sections 5 and 6.
 *
 * Activities are the seeded TRY/SHOW definitions for a programme. TRY records a
 * completion status and issue type; SHOW records a checklist and a photo.
 */

export type ActivityKind = "try" | "show";

export interface ActivityView {
  id: string;
  kind: ActivityKind;
  title: string;
  instructions: string;
  checklist: string[] | null;
  issueOptions: string[] | null;
  /** The topic (subtopic) this activity belongs to, when it is week-scoped. */
  subtopicId: string | null;
}

export async function loadActivities(
  programmeId: string,
  db: Db = createServiceClient(),
): Promise<ActivityView[]> {
  const { data } = await db
    .from("activities")
    .select("id, kind, title, instructions, checklist, issue_options, subtopic_id")
    .eq("programme_id", programmeId)
    .eq("status", "published");

  const rows = (data ?? []).map((a) => ({
    id: a.id as string,
    kind: a.kind as ActivityKind,
    title: a.title as string,
    instructions: a.instructions as string,
    checklist: (a.checklist as string[] | null) ?? null,
    issueOptions: (a.issue_options as string[] | null) ?? null,
    subtopicId: (a.subtopic_id as string | null) ?? null,
  }));

  // TRY first, then SHOW, so the course hub lists them in journey order.
  rows.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "try" ? -1 : 1));
  return rows;
}

export type SubmitResult = { ok: true } | { ok: false; error: string };

export interface TryInput {
  activityId: string;
  completionStatus: "completed" | "tried_need_help" | "unable";
  issueType: string | null;
  note: string;
}

const TRY_STATUSES = ["completed", "tried_need_help", "unable"] as const;

export async function submitTry(
  db: Db,
  learnerId: string,
  input: TryInput,
): Promise<SubmitResult> {
  const { data: activity } = await db
    .from("activities")
    .select("id, kind, issue_options, status")
    .eq("id", input.activityId)
    .maybeSingle();

  if (!activity || activity.kind !== "try" || activity.status !== "published") {
    return { ok: false, error: "This activity is not available." };
  }

  if (!TRY_STATUSES.includes(input.completionStatus)) {
    return { ok: false, error: "Choose how it went." };
  }

  const issueOptions = (activity.issue_options as string[] | null) ?? [];
  const issueType =
    input.issueType && issueOptions.includes(input.issueType) ? input.issueType : null;
  if (issueOptions.length > 0 && !issueType) {
    return { ok: false, error: "Choose what you found." };
  }

  const note = input.note.trim();
  if (note.length > 250) {
    return { ok: false, error: "Keep the note under 250 characters." };
  }

  const { error } = await db.from("try_submissions").insert({
    learner_id: learnerId,
    activity_id: input.activityId,
    completion_status: input.completionStatus,
    issue_type: issueType,
    note: note.length > 0 ? note : null,
  });

  if (error) {
    console.error("save try submission failed", error.message);
    return { ok: false, error: "Could not save. Try again." };
  }
  return { ok: true };
}

export interface ShowChecklistEntry {
  item: string;
  response: "yes" | "no" | "na";
}

export interface ShowInput {
  activityId: string;
  checklist: ShowChecklistEntry[];
  note: string;
  photoPath: string | null;
}

export async function submitShow(
  db: Db,
  learnerId: string,
  input: ShowInput,
): Promise<SubmitResult> {
  const { data: activity } = await db
    .from("activities")
    .select("id, kind, checklist, status")
    .eq("id", input.activityId)
    .maybeSingle();

  if (!activity || activity.kind !== "show" || activity.status !== "published") {
    return { ok: false, error: "This activity is not available." };
  }

  const items = (activity.checklist as string[] | null) ?? [];
  if (items.length === 0 || input.checklist.length !== items.length) {
    return { ok: false, error: "Answer every checklist item." };
  }

  // The first three checks must be Yes; the fourth may be Yes or Not applicable.
  const valid = input.checklist.every((entry, index) =>
    index < 3
      ? entry.response === "yes"
      : entry.response === "yes" || entry.response === "na",
  );
  if (!valid) {
    return {
      ok: false,
      error: "The first three checks must be Yes, and the last may be Not applicable.",
    };
  }

  if (!input.photoPath) {
    return { ok: false, error: "Add one photo before sending." };
  }

  const note = input.note.trim();
  if (note.length > 250) {
    return { ok: false, error: "Keep the note under 250 characters." };
  }

  const { error } = await db.from("show_submissions").insert({
    learner_id: learnerId,
    activity_id: input.activityId,
    photo_object_key: input.photoPath,
    checklist: input.checklist,
    note: note.length > 0 ? note : null,
    status: "submitted",
  });

  if (error) {
    console.error("save show submission failed", error.message);
    return { ok: false, error: "Could not save. Try again." };
  }
  return { ok: true };
}

export async function hasTrySubmission(
  learnerId: string,
  activityId: string,
  db: Db = createServiceClient(),
): Promise<boolean> {
  const { data } = await db
    .from("try_submissions")
    .select("id")
    .eq("learner_id", learnerId)
    .eq("activity_id", activityId)
    .limit(1)
    .maybeSingle();
  return Boolean(data);
}

export async function hasShowSubmission(
  learnerId: string,
  activityId: string,
  db: Db = createServiceClient(),
): Promise<boolean> {
  const { data } = await db
    .from("show_submissions")
    .select("id")
    .eq("learner_id", learnerId)
    .eq("activity_id", activityId)
    .limit(1)
    .maybeSingle();
  return Boolean(data);
}

/**
 * Get the lesson (topic) id that an activity belongs to, via its subtopic.
 * Returns null if the activity has no subtopic or the chain is broken.
 */
export async function activityLessonId(
  activityId: string,
  db: Db = createServiceClient(),
): Promise<string | null> {
  const { data: activity } = await db
    .from("activities")
    .select("subtopic_id")
    .eq("id", activityId)
    .maybeSingle();
  if (!activity?.subtopic_id) return null;
  const { data: sub } = await db
    .from("subtopics")
    .select("topic_id")
    .eq("id", activity.subtopic_id)
    .maybeSingle();
  return (sub?.topic_id as string) ?? null;
}
