/**
 * Which instance this process is: the demo or production.
 *
 * One codebase serves both. `APP_INSTANCE=demo` turns on the demo shell: the
 * four use-case tiles on the home screen, the "Reset demo progress" controls
 * and the demo-only routes. When the variable is unset (or anything other than
 * "demo") the app behaves as production: the home screen lists the learner's
 * enrolled courses and no demo controls exist.
 *
 * Localhost and any demo deployment set APP_INSTANCE=demo in their environment;
 * the production deployment leaves it unset.
 */
export function isDemoInstance(): boolean {
  return process.env.APP_INSTANCE === "demo";
}

/**
 * Whether limits and gates are enforced in this process.
 *
 * The demo instance runs free of every limit and gate so a presenter can move
 * freely: no rate limits, no once-a-day limit, no locked topics or SHOWs, no
 * TRY requirement, no cohort window or freeze, and no not-started guards on
 * the lesson pages. Production (the default, APP_INSTANCE unset) enforces all
 * of them.
 */
export function gatesEnforced(): boolean {
  return !isDemoInstance();
}
