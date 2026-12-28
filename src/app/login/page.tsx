import { redirect } from "next/navigation";

import { currentLearner } from "../../lib/auth/session.ts";
import { LoginForm } from "./LoginForm.tsx";

/**
 * Sign in.
 *
 * A server wrapper so an already signed in learner is sent straight to Today
 * rather than being shown a form for a session they already have. That also
 * breaks any loop where a cached page kept returning someone here.
 *
 * If no backend is configured `currentLearner` returns null and the form is
 * shown, which is the right failure mode: the screen still works and the error
 * appears on submit.
 */
export default async function LoginPage() {
  const learner = await currentLearner();
  if (learner) redirect("/home");

  return <LoginForm />;
}