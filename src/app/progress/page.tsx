import { redirect } from "next/navigation";

/** Progress was removed; the Leaderboard is the replacement tab. */
export default function ProgressPage() {
  redirect("/leaderboard");
}
