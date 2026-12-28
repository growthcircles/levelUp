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

export interface LeaderboardView extends Leaderboard {
  programmeName: string | null;
}

/**
 * Weekly leaderboard for the signed-in learner's programme, 5.8.
 *
 * Read here rather than through the HTTP route, so a server component does not
 * have to call its own API. The route and the page share this one function, which
 * keeps them from disagreeing about what counts.
 */
export async function loadLeaderboard(learner: {
  learnerId: string;
  timezone: string;
  weekStart: number;
}): Promise<LeaderboardView> {
  const service = createServiceClient();
  const weekStart = weekStartIn(learner.timezone, learner.weekStart);

  const { data: enrolment } = await service
    .from("enrolments")
    .select("programme_id, programmes(name)")
    .eq("learner_id", learner.learnerId)
    .order("enrolled_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const programmeId =
    (enrolment as { programme_id?: string } | null)?.programme_id ?? null;
  const programmeName =
    ((enrolment as { programmes?: { name?: string } } | null)?.programmes?.name) ??
    null;

  const { data: ledger } = await service
    .from("points_ledger")
    .select("learner_id, base_points")
    .eq("provisional", false)
    .is("reversed_at", null)
    .gte("awarded_at", weekStart.toISOString());

  const pointsByLearner = new Map<string, number>();
  for (const row of (ledger ?? []) as LedgerRow[]) {
    pointsByLearner.set(
      row.learner_id,
      (pointsByLearner.get(row.learner_id) ?? 0) + row.base_points,
    );
  }

  if (pointsByLearner.size === 0) {
    return { weekStart, top: [], you: null, programmeName };
  }

  const { data: learners } = await service
    .from("learners")
    .select("id, full_name, display_name")
    .in("id", Array.from(pointsByLearner.keys()));

  let optedOut = new Set<string>();
  if (programmeId) {
    const { data: optouts } = await service
      .from("leaderboard_optouts")
      .select("learner_id")
      .eq("programme_id", programmeId);
    optedOut = new Set(((optouts ?? []) as OptoutRow[]).map((o) => o.learner_id));
  }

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

  return { ...board, programmeName };
}