import { NextResponse } from "next/server";

import { currentLearner } from "../../../lib/auth/session.ts";
import { loadLeaderboard } from "../../../lib/services/leaderboard.ts";

/**
 * Weekly leaderboard for the signed-in learner's programme, 5.8.
 *
 * The work lives in the service, so the page and this route cannot disagree about
 * which points count or where the week starts.
 */
export async function GET(): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const board = await loadLeaderboard(learner);

  return NextResponse.json({
    weekStart: board.weekStart,
    top: board.top,
    you: board.you,
  });
}