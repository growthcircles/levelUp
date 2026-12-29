/**
 * Demo rehearsal: walks the full demo journey against a running app.
 *
 * Usage: node scripts/rehearse-demo.mjs [baseUrl]
 * Default baseUrl: http://localhost:3000
 *
 * Steps: login -> reset (fresh) -> welcome -> video -> pre-course assessment ->
 * course hub -> lessons -> DailyChallenge (answer 3, re-serve to prove resume,
 * answer the rest, complete) -> TRY -> SHOW (photo upload + checklist) ->
 * post-assessment + summary -> profile -> final reset.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const APP_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");

function loadEnv() {
  const out = {};
  for (const line of readFileSync(join(APP_ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq > 0) out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
  }
  return out;
}

const env = loadEnv();
const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});

let cookie = "";
let failures = 0;

function check(label, ok, detail = "") {
  if (ok) console.log(`PASS  ${label}`);
  else {
    failures += 1;
    console.log(`FAIL  ${label} ${detail}`);
  }
}

async function call(path, opts = {}) {
  const headers = { ...(opts.headers ?? {}) };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${BASE}${path}`, { ...opts, headers, redirect: "manual" });
  const sc = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  if (sc.length > 0) cookie = sc.map((c) => c.split(";")[0]).join("; ");
  return res;
}

async function json(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

// ------------------------------------------------------------------ login
const loginRes = await call("/api/auth/login", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ identity: "+966501234567", password: "levelup123" }),
});
check("login as demo learner", loginRes.status === 200, `status ${loginRes.status}`);

// ------------------------------------------------------------------ lookups
const { data: programme } = await service
  .from("programmes")
  .select("id")
  .eq("name", "Essentials of Merchandising")
  .maybeSingle();
const programmeId = programme.id;

const { data: activities } = await service
  .from("activities")
  .select("id, kind, checklist, issue_options")
  .eq("programme_id", programmeId);
const tryActivity = activities.find((a) => a.kind === "try");
const showActivity = activities.find((a) => a.kind === "show");

const { data: assessmentQs } = await service
  .from("questions")
  .select("id")
  .eq("programme_id", programmeId)
  .eq("is_assessment", true)
  .order("sort_order", { ascending: true });

const { data: topic } = await service
  .from("topics")
  .select("id")
  .eq("programme_id", programmeId)
  .order("sort_order", { ascending: true })
  .limit(1)
  .maybeSingle();

// ------------------------------------------------------------------ fresh state
const resetRes = await call("/api/demo/reset", { method: "POST" });
check("reset demo progress", resetRes.status === 200, `status ${resetRes.status}`);

const hub = await call(`/courses/${programmeId}`);
const hubBody = await hub.text();
check(
  "fresh hub redirects to the course introduction",
  hub.status === 307 ||
    hub.status === 302 ||
    (hub.status === 200 && hubBody.includes(`/courses/${programmeId}/welcome`)),
  `status ${hub.status}`,
);

for (const [label, path] of [
  ["welcome", `/courses/${programmeId}/welcome`],
  ["video intro", `/courses/${programmeId}/video-intro`],
  ["pre-course", `/courses/${programmeId}/pre-course`],
]) {
  const r = await call(path);
  check(`${label} page loads`, r.status === 200, `status ${r.status}`);
}

// ------------------------------------------------------------------ pre assessment
const preBody = {
  programmeId,
  phase: "pre",
  answers: assessmentQs.map((q) => ({
    questionId: q.id,
    selectedIndex: 0,
    confidence: "certain",
  })),
};
const preRes = await call("/api/assessments", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(preBody),
});
const preJson = await json(preRes);
check(
  "pre-course assessment saved",
  preRes.status === 200 && preJson.ok === true && preJson.total === 5,
  JSON.stringify(preJson),
);

const markerRes = await call(`/api/courses/${programmeId}/complete-pre-course`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
});
check("complete-pre-course marker", markerRes.status === 200, `status ${markerRes.status}`);

const hub2 = await call(`/courses/${programmeId}`);
check("course hub loads after start", hub2.status === 200, `status ${hub2.status}`);

const lessonsRes = await call(`/courses/${programmeId}/lessons`);
check("lessons page loads", lessonsRes.status === 200, `status ${lessonsRes.status}`);

const lessonRes = await call(`/courses/${programmeId}/lessons/${topic.id}`);
check("lesson page loads", lessonRes.status === 200, `status ${lessonRes.status}`);

// ------------------------------------------------------------------ daily challenge
const serveRes = await call(`/api/daily-challenge?course=${programmeId}`, { method: "POST" });
const serveText = await serveRes.text();
let served = {};
try {
  served = JSON.parse(serveText);
} catch {
  served = {};
}
check(
  "daily challenge served (8 questions)",
  serveRes.status === 200 &&
    typeof served.DailyChallengeId === "string" &&
    Array.isArray(served.questions) &&
    served.questions.length === 8,
  `status ${serveRes.status} body: ${serveText.slice(0, 200)}`,
);

function responseFor(q) {
  switch (q.questionType) {
    case "single_choice":
      return { index: 0 };
    case "multi_choice":
      return { indices: [0] };
    case "fill_blank":
      return { values: [""] };
    case "ordering":
      return { order: q.body.items.map((_, i) => i) };
    default:
      return { index: 0 };
  }
}

async function answer(q) {
  const r = await call("/api/daily-challenge/answer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      DailyChallengeId: served.DailyChallengeId,
      questionId: q.id,
      response: responseFor(q),
      confidence: "certain",
      cardShown: false,
    }),
  });
  return r.status;
}

let firstThree = 0;
for (const q of served.questions.slice(0, 3)) {
  if ((await answer(q)) === 200) firstThree += 1;
}
check("first 3 answers accepted", firstThree === 3, `accepted ${firstThree}/3`);

// Mid-round refresh: re-serving returns the same challenge with the answers kept.
const resumeRes = await call(`/api/daily-challenge?course=${programmeId}`, { method: "POST" });
const resumed = await json(resumeRes);
const answeredCount = resumed.answered ? Object.keys(resumed.answered).length : 0;
check(
  "mid-round refresh keeps the same challenge and answers",
  resumed.DailyChallengeId === served.DailyChallengeId && answeredCount === 3,
  `id ${resumed.DailyChallengeId}, answered ${answeredCount}`,
);

let rest = 0;
for (const q of served.questions.slice(3)) {
  if ((await answer(q)) === 200) rest += 1;
}
check("remaining answers accepted", rest === served.questions.length - 3, `accepted ${rest}`);

const completeRes = await call("/api/daily-challenge/complete", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ DailyChallengeId: served.DailyChallengeId, durationMs: 1000 }),
});
check("daily challenge complete", completeRes.status === 200, `status ${completeRes.status}`);

// ------------------------------------------------------------------ TRY
const tryRes = await call("/api/activities/try", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    activityId: tryActivity.id,
    completionStatus: "completed",
    issueType: (tryActivity.issue_options ?? [])[0] ?? null,
    note: "Rehearsal note",
  }),
});
check("TRY submission saved", tryRes.status === 200, `status ${tryRes.status}`);

// ------------------------------------------------------------------ SHOW
const photoBytes = readFileSync(join(APP_ROOT, "public", "videos", "opening_ver2.jpg"));
const form = new FormData();
form.append("file", new Blob([photoBytes], { type: "image/jpeg" }), "shelf.jpg");
const uploadRes = await call("/api/missions/evidence", { method: "POST", body: form });
const upload = await json(uploadRes);
check(
  "SHOW photo uploaded",
  uploadRes.status === 200 && upload.ok === true && typeof upload.path === "string",
  JSON.stringify(upload).slice(0, 120),
);

const checklist = (showActivity.checklist ?? []).map((item, i) => ({
  item,
  response: i < 3 ? "yes" : "na",
}));
const showRes = await call("/api/activities/show", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    activityId: showActivity.id,
    checklist,
    note: "Rehearsal note",
    photoPath: upload.path,
  }),
});
check("SHOW submission saved", showRes.status === 200, `status ${showRes.status}`);

// ------------------------------------------------------------------ post assessment
const postRes = await call("/api/assessments", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ ...preBody, phase: "post" }),
});
const postJson = await json(postRes);
check(
  "post-course assessment saved",
  postRes.status === 200 && postJson.ok === true && postJson.total === 5,
  JSON.stringify(postJson),
);

const summaryRes = await call(`/api/assessments?course=${programmeId}`);
const summary = await json(summaryRes);
check(
  "assessment summary returns before/after",
  summaryRes.status === 200 &&
    Boolean(summary.baseline) &&
    Boolean(summary.post) &&
    typeof summary.differencePoints === "number",
  JSON.stringify(summary).slice(0, 160),
);

// ------------------------------------------------------------------ profile + final reset
const profileRes = await call("/profile");
check("profile page loads", profileRes.status === 200, `status ${profileRes.status}`);

const finalReset = await call("/api/demo/reset", { method: "POST" });
check("final reset", finalReset.status === 200, `status ${finalReset.status}`);

const afterReset = await call(`/courses/${programmeId}`);
const afterResetBody = await afterReset.text();
check(
  "after reset the hub returns to the course introduction",
  afterReset.status === 307 ||
    afterReset.status === 302 ||
    (afterReset.status === 200 && afterResetBody.includes(`/courses/${programmeId}/welcome`)),
  `status ${afterReset.status}`,
);

console.log(
  `\n${failures === 0 ? "REHEARSAL PASSED" : `REHEARSAL FAILED (${failures} failures)`}`,
);
process.exit(failures === 0 ? 0 : 1);
