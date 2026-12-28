import { redirect } from "next/navigation";

import { currentLearner } from "../lib/auth/session.ts";

/**
 * Root route.
 *
 * Opening the link should give the learner the app, not a page about the app.
 * A signed-out visitor lands on sign in, a signed-in learner goes to Today.
 * The product description lives at /about for anyone who needs it.
 */
export default async function RootPage() {
  const learner = await currentLearner();
  redirect(learner ? "/home" : "/login");
}