import "server-only";

import { createServiceClient } from "../supabase/service.ts";
import { weekStartIn } from "../domain/orgtime.ts";
import { buildLeaderboard, type Leaderboard } from "../domain/leaderboard.ts";

interface LedgerRow {
  learner_id: string;
  base_points: number;
}

interface LearnerRow {
  id: string;
  full_name: string;
  display_name: string | null;
}

interface OptoutRow {
  learner_id: string;
}

export interface LeaderboardCourse {
  programmeId: string;
  programmeName: string;
}

export interface LeaderboardView extends Leaderboard {
  programmeName: string | null;
  /** The courses this learner is enrolled on, for the course dropdown. */
  courses: LeaderboardCourse[];
  /** The course whose weekly board is shown, or null when there is none. */
  selectedProgrammeId: string | null;
}

/**
 * Weekly leaderboard for one course the learner is enrolled on, 5.8.
 *
 * Each board shows only learners enrolled on the same programme, so someone
 * taking three courses is never compared against someone taking one. The
 * courses list feeds the dropdown and only ever contains this learner's own
 * enrolments; when no course is asked for, the most recent enrolment is used.
 *
 * Read here rather than through the HTTP route, so a server component does not
 * have to call its own API. The route and the page share this one function, which
 * keeps them from disagreeing about what counts.
 */
export async function loadLeaderboard(
  learner: {
    learnerId: string;
    timezone: string;
    weekStart: number;
  },
  options?: { programmeId?: string | null },
): Promise<LeaderboardView> {
  const service = createServiceClient();
  const weekStart = weekStartIn(learner.timezone, learner.weekStart);

  // The courses this learner may switch between: their open enrolments.
  const { data: enrolments } = await service
    .from("enrolments")
    .select("programme_id, programmes(name)")
    .eq("learner_id", learner.learnerId)
    .in("status", ["active", "paused"])
    .order("enrolled_at", { ascending: false });

  const courses: LeaderboardCourse[] = [];
  const seen = new Set<string>();
  for (const row of enrolments ?? []) {
    const programmeId = row.programme_id as string | null;
    if (!programmeId || seen.has(programmeId)) continue;
    seen.add(programmeId);
    const name =
      ((row.programmes as unknown as { name?: string } | null)?.name) ?? "Course";
    courses.push({ programmeId, programmeName: name });
  }

  const requested = options?.programmeId ?? null;
  const selectedProgrammeId =
    requested && seen.has(requested) ? requested : courses[0]?.programmeId ?? null;

  const base: LeaderboardView = {
    weekStart,
    top: [],
    you: null,
    programmeName: null,
    courses,
    selectedProgrammeId,
  };

  if (!selectedProgrammeId) return base;

  const programmeName =
    courses.find((c) => c.programmeId === selectedProgrammeId)?.programmeName ??
    null;

  // Peers are the learners enrolled on the same course.
  const { data: peerRows } = await service
    .from("enrolments")
    .select("learner_id")
    .eq("programme_id", selectedProgrammeId)
    .in("status", ["active", "paused"]);
  const peers = new Set((peerRows ?? []).map((row) => row.learner_id as string));

  const { data: ledger } = await service
    .from("points_ledger")
    .select("learner_id, base_points")
    .eq("programme_id", selectedProgrammeId)
    .eq("provisional", false)
    .is("reversed_at", null)
    .gte("awarded_at", weekStart.toISOString());

  const pointsByLearner = new Map<string, number>();
  for (const row of (ledger ?? []) as LedgerRow[]) {
    if (!peers.has(row.learner_id)) continue;
    pointsByLearner.set(
      row.learner_id,
      (pointsByLearner.get(row.learner_id) ?? 0) + row.base_points,
    );
  }

  if (pointsByLearner.size === 0) {
    return { ...base, programmeName };
  }

  const { data: learners } = await service
    .from("learners")
    .select("id, full_name, display_name")
    .in("id", Array.from(pointsByLearner.keys()));

  const { data: optouts } = await service
    .from("leaderboard_optouts")
    .select("learner_id")
    .eq("programme_id", selectedProgrammeId);
  const optedOut = new Set(((optouts ?? []) as OptoutRow[]).map((o) => o.learner_id));

  const lookup = new Map(((learners ?? []) as LearnerRow[]).map((l) => [l.id, l]));

  const weeklyPoints = Array.from(pointsByLearner.entries()).map(
    ([learnerId, points]) => {
      const row = lookup.get(learnerId);
      return {
        learnerId,
        displayName: row?.display_name ?? row?.full_name ?? "Learner",
        points,
        optedOut: optedOut.has(learnerId),
      };
    },
  );

  const board = buildLeaderboard({
    weekStart,
    points: weeklyPoints,
    viewerId: learner.learnerId,
  });

  return { ...board, programmeName, courses, selectedProgrammeId };
}