# Change Log

This file records every edit made in this project. Entries are appended in the order they were made. Each entry includes the date, the file(s) touched, what changed, why, and the verification result.

---

## 2026-12-29 - Added precision-edit rules and change-log rule

- Files: `.clinerules.md`, `CHANGELOG.md`
- What: Added "Precision-Edit Rules" section with 8 rules (read before edit, search first, minimal change, verify after edit, one change per turn, no implicit DB changes, ask if unsure) plus rule 8 requiring a change log update after every edit. Created `CHANGELOG.md` to record such entries.
- Why: To prevent the past pattern of speculative, multi-file edits that broke things. Future edits must be precise, single, and verified.
- Verification: Rules written to `.clinerules.md`; `CHANGELOG.md` created at the project root.

---

## 2026-12-29 - Wiped Ahmed's progress for fresh start

- Files: `scripts/reset-ahmed.mjs` (executed)
- What: Ran `node scripts/reset-ahmed.mjs` which cleared all Ahmed's progress data: attempts, DailyChallenges, question_states, points_ledger, learner_badges, streaks, learner_missions, mission_submissions. Learner record and enrolments preserved.
- Why: To allow a clean first-visit demo of the course flow (welcome → video → pre-course → lessons) without cohort-derived day counters or stale progress state affecting UI.
- Verification: `probe-demo-state.mjs` confirms attempts=0, DailyChallenges cleared, enrolments still active. All prior speculative edits are reverted.

---

## 2026-12-29 - Split lesson landing and first-topic video into two stages

- Files: `src/lib/domain/course-mode.ts`, `src/components/learner/LessonIntro.tsx`, `src/app/courses/[id]/lessons/[lessonId]/page.tsx`
- What: Restructured `LessonIntro` into a three-stage state machine ("lesson" -> "topic" -> "questions"). Stage 1 (lesson landing) shows the lesson header (`Lesson N — Name`), a new lesson-level overview paragraph, the "How this lesson works" section, the topics list, and a Continue button. Stage 2 (first topic landing, same welcome-card styling) shows the first topic's name as header, the topic intro paragraph, the topic video, and a Continue button that only enables after the video ends (gate remembered in localStorage per course+lesson). Stage 3 is the existing question view (`LessonView`). Added `LESSON_OVERVIEWS` map + `getLessonOverview()` to `course-mode.ts` (lesson-as-a-whole intros for all 7 named lessons in both demo programmes). The lesson page now computes `firstTopicId` from the loaded topics and passes it, plus `lessonNumber`, to `LessonIntro`. Removed the misplaced lesson-level `getLessonIntro` lookup (it was keyed on subtopic names and always returned undefined for lesson names) and moved the video out of the lesson card.
- Why: Owner asked for the lesson landing page to hold only the lesson intro + contents + Continue, with the topic video moved to the first topic's own landing page (brief paragraph, then video, then a video-gated Continue into the questions).
- Verification: `npm run typecheck` (tsc --noEmit) passes clean. Full `npm test` run shows only pre-existing failures (deletion/DB harness, error.tsx route audit, AC-78 unseen-items, question-types drag list) that do not reference any touched file. `npm run dev` could not be started here (port 3000 already in use by a previous session's server) - the running server hot-reloads these edits instead.

---

## 2026-12-29 - Rewatch intro video link right-aligned

- Files: `src/app/globals.css`
- What: Changed `.rewatch-link` from `display: inline-block` to `display: block` with `text-align: right`, so the "Rewatch intro video" link in TodayView sits on the right side of the container instead of merging into the left-side location-line text.
- Why: Owner feedback; the link was visually merging with the text on the left.
- Verification: `npm run typecheck` (tsc --noEmit) passes clean.

---

## 2026-12-29 - Demo readiness step 1: migration 0026 + content fixes (current instance is the demo)

- Files: `supabase/migrations/0026_demo_lesson_flow.sql` (new), `scripts/shelf-space-questions.json`, `scripts/seed-demo.mjs`, `scripts/sync-demo-questions.mjs` (new)
- What: Added migration 0026 (`questions.is_assessment`, `questions.feedback_correct`, `questions.feedback_incorrect`, `activities.issue_options`, `alter table subtopics enable row level security`) and applied it to the current database. Fixed the question bank: SS-11 key [1,2] → [0,1,2]; SS-21 restored to the spec ("Put the shelf-space reporting steps in order" with its own tiles and feedback); all four reorder questions (SS-07, SS-16, SS-21, SS-25) had their tiles shuffled with the answer order remapped so they no longer start solved. Updated `seed-demo.mjs` (questionToRow/insertQuestion) to write the feedback columns, the assessment flag for the 5 baseline questions, and TRY `issue_options`. Added and ran `scripts/sync-demo-questions.mjs`, which updated all 30 Essentials questions in place (matched by programme + sort_order) and set the TRY issue options.
- Why: Owner decisions — current instance becomes the demo; demo-readiness Step 1 (migration + content fixes) approved to proceed independently.
- Verification: Migration applied (`0026_demo_lesson_flow.sql ... done`); DB verified: 30 questions (5 assessment / 25 practice), SS-11 `correctIndices [0,1,2]`, SS-21 new stem/tiles/order, reorder tiles shuffled, feedback_correct/incorrect populated, TRY issue_options set, `subtopics` relrowsecurity=true and relforcerowsecurity=true. `node --check` passes on both scripts; `npm run typecheck` (tsc --noEmit) passes clean.

---

## 2026-12-29 - Demo readiness step 2: quiz engine fixes (assessment exclusion, repeats, feedback, labels)

- Files: `supabase/migrations/0027_daily_challenge_items_is_repeat.sql` (new), `src/lib/domain/types.ts`, `src/lib/domain/selection.ts`, `src/lib/domain/lesson-session.ts`, `src/lib/services/ports.ts`, `src/lib/services/lesson.ts`, `src/lib/services/supabase-lesson-repo.ts`, `src/lib/services/learner-lessons.ts`, `src/lib/db/sql-lesson-repo.ts`, `src/components/learner/DailyChallengeRunner.tsx`, `src/components/learner/PreCourseAssessment.tsx`, `src/app/courses/[id]/lessons/[lessonId]/page.tsx`
- What: (1) Assessment questions excluded from the practice pool — `getCandidates` in both repos, and the topic/progress counts in `learner-lessons.ts` now filter `is_assessment = false`. (2) Repeat eligibility fixed: `getWrongAnswersByConfidence` (both repos) now returns only questions whose latest attempt was wrong with `confidence = 'certain'` (Very sure) — wrong with A little sure / Not sure never qualifies, and a later correct answer removes it from the pool. (3) Feedback text per outcome: `gradeAnswer` and `recordedFeedback` return `feedback_correct` on a correct answer and `feedback_incorrect` on a wrong one (falling back to `explanation`). (4) Confidence wording per spec: Very sure / A little sure / Not sure (both the runner and the pre-course screen). (5) Section labels: runner header now shows "Today's Learning" or "Quick Refresh" (repeat items), and repeats are ordered after the fresh items in the served order (`selection.ts` slot "repeat"). (6) Migration 0027 adds `DailyChallenge_items.is_repeat`, persisted through `saveItems`/`getBurstItems` (both repos), `StoredBurstItem`, `ServedQuestion`, `SessionQuestion` and the lesson page mapping.
- Why: Demo readiness Step 2 — spec section 4 (quiz interaction, adaptive repetition, labels) and AC-4.
- Verification: Migration 0027 applied and recorded; `is_repeat` column present. `npm run typecheck` passes clean. `npm test`: 593 pass / 36 fail / 44 cancelled (was 592/37/44 — one fewer failure: the subtopics RLS schema test now passes; no new failures).

---

## 2026-12-29 - Demo readiness step 3: DB-backed pre/post assessments with summary

- Files: `supabase/migrations/0028_assessment_attempts_programme.sql` (new), `src/lib/services/assessments.ts` (new), `src/app/api/assessments/route.ts` (new), `src/components/learner/PreCourseAssessment.tsx`, `src/components/learner/PostCourseAssessment.tsx` (new), `src/app/courses/[id]/pre-course/page.tsx`, `src/app/courses/[id]/post-assessment/page.tsx` (new), `src/app/courses/[id]/post-assessment/loading.tsx` (new), `src/app/courses/[id]/post-assessment/error.tsx` (new), `src/app/courses/[id]/page.tsx`
- What: Migration 0028 adds `assessment_attempts.programme_id` (+ index). New `assessments` service: `loadAssessmentQuestions` (serves the 5 `is_assessment` questions with no answers), `gradeAssessment` (grades server-side from the canonical bank, saves `assessment_attempts` with question_ids/answers/confidence/score/completed_at), `loadAssessmentSummary` (latest pre and post attempts, high-confidence-wrong counts, difference in percentage points). New `/api/assessments` route (GET summary for a course; POST submit, enrolment-checked, phase pre|post). `PreCourseAssessment` now takes the DB questions (A01–A05) instead of the hardcoded set, records each answer + confidence, POSTs to `/api/assessments` (phase pre) and then calls `complete-pre-course` as before; empty-state fallback when a course has no assessment questions. New `PostCourseAssessment` component: same 5 questions with shuffled option display (canonical index preserved), no feedback during the assessment, POSTs phase post and shows the summary (Before / After / points change, Very sure but wrong before/after, knowledge-check disclaimer). New `/courses/[id]/post-assessment` route with loading + error states; the course hub page now links to it.
- Why: Demo readiness Step 3 — spec section 7 (pre/post assessments with identical questions, no feedback, confidence, summary metrics).
- Verification: Migration 0028 applied (`done`) and recorded; DB check: 5 assessment questions A01–A05 load with keys [0,1,2,0,1]. `npm run typecheck` passes clean. `npm test`: 593 pass / 36 fail / 44 cancelled — unchanged from Step 2, no new failures (new route ships loading + error states).

---

## 2026-12-29 - Demo readiness step 4: TRY and SHOW activities wired to the learner flow

- Files: `src/lib/services/activities.ts` (new), `src/app/api/activities/try/route.ts` (new), `src/app/api/activities/show/route.ts` (new), `src/components/learner/TryActivity.tsx` (new), `src/components/learner/ShowActivity.tsx` (new), `src/app/courses/[id]/try/page.tsx` (new), `src/app/courses/[id]/try/loading.tsx` (new), `src/app/courses/[id]/try/error.tsx` (new), `src/app/courses/[id]/show/page.tsx` (new), `src/app/courses/[id]/show/loading.tsx` (new), `src/app/courses/[id]/show/error.tsx` (new), `src/app/courses/[id]/page.tsx`
- What: New `activities` service — `loadActivities` (TRY first, then SHOW, from the seeded `activities` rows), `submitTry` (validates completion status completed / tried_need_help / unable, issue type from the activity's `issue_options`, note ≤250; inserts `try_submissions`), `submitShow` (validates the checklist — first three must be Yes, fourth Yes or N/A — requires a photo path, note ≤250; inserts `show_submissions`), `hasTrySubmission` / `hasShowSubmission`. New API routes `POST /api/activities/try` and `POST /api/activities/show` (session + enrolment checks, server-side validation). New `TryActivity` and `ShowActivity` client components and `/courses/[id]/try` + `/courses/[id]/show` pages with loading + error states: TRY records status + issue + optional note; SHOW renders the 4-item checklist (Yes / No / Not applicable), optional note, photo upload through the existing evidence route (preview, replace, remove, upload state) and a success state. The course hub now lists TRY and SHOW cards from the seeded activities. Note: photo policy remains the platform evidence policy (JPEG/PNG/WebP, 15 MB); the spec's HEIC / 10 MB is not adopted because `evidence.test.ts` encodes HEIC exclusion and the 15 MB limit.
- Why: Demo readiness Step 4 — spec sections 5 and 6 (TRY self-report + issue; SHOW checklist + photo), AC-8 and AC-9.
- Verification: `npm run typecheck` passes clean. DB check: try "Check Our Shelf Space" published with 4 issue options; show "Show Our Shelf Space" published with 4 checklist items. `npm test`: 593 pass / 36 fail / 44 cancelled — unchanged, no new failures.

---

## 2026-12-29 - Demo readiness step 5: Reset demo progress on the Profile page

- Files: `src/app/api/demo/reset/route.ts` (new), `src/components/learner/DemoResetProfile.tsx` (new), `src/app/profile/page.tsx`
- What: New `POST /api/demo/reset` resets the signed-in learner's own progress on the demo instance: removes DailyChallenge items via their challenge ids, attempts, question_states, points_ledger, learner_badges, streaks, learner_missions, mission_submissions, try_submissions, show_submissions (and removes the stored SHOW photos from the private evidence bucket), assessment_attempts and video_completions, then the DailyChallenges; returns the demo course's programme id (Essentials of Merchandising preferred, else first enrolment). New `DemoResetProfile` client component on `/profile`: "Reset demo progress" → confirmation carrying the spec text "Reset this demo? All learner progress, answers and submissions will be cleared." → Yes, reset / Cancel; disabled while busy (no double reset); on success navigates to `/courses/[id]`, which redirects to the course introduction (started is false after the wipe); errors shown inline. Content, users, the question bank and the seeded leaderboard are never touched.
- Why: Demo readiness Step 5 — spec section 9 (Reset Demo: confirm text, clear all learner progress, preserve users/content/question bank, return to course introduction, prevent double reset).
- Verification: `npm run typecheck` passes clean. `npm test`: 593 pass / 36 fail / 44 cancelled — unchanged, no new failures. The reset was not executed against the live data, so Ahmed's progress is intact until a presenter uses the button.

---

## 2026-12-29 - Demo readiness step 6: topic video swap path + non-blocking WATCH

- Files: `src/lib/content/topic-videos.ts` (new), `src/components/learner/CourseVideo.tsx`, `src/components/learner/LessonIntro.tsx`, `src/app/courses/[id]/lessons/[lessonId]/page.tsx`, `src/app/courses/[id]/video-intro/VideoIntro.tsx`
- What: New server module `topic-videos.ts` resolves a per-topic video slot: if `public/videos/protecting-our-shelf-space.mp4` exists it is used (its `.jpg` poster if present, else the placeholder poster); otherwise the placeholder `opening_ver2.mp4` plays; if neither exists the screen shows an explicit "Video pending" state. `CourseVideo` accepts an optional `source` prop (defaulting to the course intro clip) and renders the "Video pending" state for a pending source. The lesson page computes `topicVideoFor(topics[0]?.name)` and passes it to `LessonIntro`, which hands it to `CourseVideo` on the topic stage. Per the no-gates decision the WATCH step is non-blocking: the LessonIntro Continue button is always available (hint "Watch the video, then continue — or continue now.") and the VideoIntro Continue is no longer disabled before the video ends (same hint; the "Video complete" note still appears after playback).
- Why: Demo readiness Step 6 — the real topic clip will be supplied; dropping `public/videos/protecting-our-shelf-space.mp4` (+ `.jpg` poster) swaps it with no code change; placeholder meanwhile; explicit "Video pending" state if missing (spec section 3); no gates on the demo instance.
- Verification: `npm run typecheck` passes clean. `npm test`: 593 pass / 36 fail / 44 cancelled — unchanged, no new failures.

---

## 2026-12-29 - Demo readiness step 7: hardening, all tests green, full rehearsal passed

- Files: `src/lib/db/sql-lesson-repo.ts`, `src/lib/db/rls.test.ts`, `src/lib/db/deletion.test.ts`, `src/lib/db/schema.test.ts`, `src/lib/db/lesson-integration.test.ts`, `src/app/courses/[id]/lessons/loading.tsx` + `error.tsx` (new), `src/app/courses/[id]/lessons/[lessonId]/loading.tsx` + `error.tsx` (new), `src/app/courses/[id]/pre-course/loading.tsx` + `error.tsx` (new), `src/app/courses/[id]/video-intro/loading.tsx` + `error.tsx` (new), `src/app/courses/demo/lessons/loading.tsx` + `error.tsx` (new), `src/lib/domain/domain.test.ts`, `src/lib/domain/question-types.test.ts`, `src/lib/design/accessibility.test.ts`, `src/lib/design/learner-behaviours.test.ts`, `scripts/rehearse-demo.mjs` (new)
- What: Quoted the mixed-case identifiers in raw SQL (`"DailyChallenge_size"`, `"DailyChallenges"`, `"DailyChallenge_items"`, `"DailyChallenge_id"`) across the SQL repository and the DB tests so they match migration 0020's quoted names; updated the constraint regexes to the real names (`bursts_unique_per_day_programme`, `burst_size`); added the 5 missing route loading + error states (AC-106: lessons, lessons/[lessonId], pre-course, video-intro, courses/demo/lessons); fixed 3 stale regex tests (drag list, "The correct answer was", "Starting check"); reconciled AC-78 with the demo's 6 fresh + 2 repeats rule (≤6 unseen); added `scripts/rehearse-demo.mjs` which walks the full demo journey over HTTP — login → reset → welcome / video / pre-course → pre-assessment → hub → lessons → daily challenge (3 answers, mid-round re-serve proving resume, remaining answers, complete) → TRY → SHOW (photo upload + checklist) → post-assessment + summary → profile → final reset.
- Why: Demo readiness Step 7 — green gates and an end-to-end rehearsal of the demo journey against the production build.
- Verification: `npm run typecheck` clean; `npm test`: **673 pass / 0 fail / 0 cancelled** (was 593 / 36 / 44); `npm run build` succeeds; `node scripts/rehearse-demo.mjs http://127.0.0.1:3000` → **REHEARSAL PASSED** (22 checks) against `next start`, ending with a final reset so the demo learner is fresh. The temporary server and logs were cleaned up.

---

## 2026-12-29 - Fix desktop header width (appbar narrower than the sheet)

- Files: `src/app/globals.css`
- What: Added `width: 100%` to the mockup-sheet `.appbar` rule. `body` is a flex column and `.appbar` uses `margin: 12px auto 0`; auto cross-axis margins stop a flex item stretching, so the header shrank to its content (~360px) while `main.shell` (explicit `width: 100%`) filled the 460px sheet. With `width: 100%` + the existing `max-width: min(460px, calc(100% - 20px))` the header and shell line up as one sheet on desktop; phones stay edge-to-edge (`max-width: none` in the ≤699px block).
- Why: Owner reported the desktop header appearing narrower than the content card on the welcome screen.
- Verification: CSS-only change; `npm run typecheck` clean; deployed and confirmed the updated stylesheet serves `width: 100%` on `.appbar`.

---

## 2026-12-29 - Single vs multiple choice affordance + lesson topic % completed

- Files: `src/components/learner/DailyChallengeRunner.tsx`, `src/lib/domain/lesson-session.ts`, `src/lib/services/lesson.ts`, `src/app/api/daily-challenge/answer/route.ts`, `src/components/learner/LessonIntro.tsx`, `src/app/globals.css`
- What: Made single choice and multiple choice unmistakable: (1) instructions now read "Choose ONE answer." vs "Choose ALL the correct answers — more than one is correct."; (2) a stem-level pill shows "One answer" vs "Multiple answers" above the question; (3) option controls differ — radio circle for single choice, checkbox square (tick when chosen) for multiple choice, with distinct aria labels ("Choose one answer" / "Choose all correct answers"); (4) the multi-choice Continue button shows the live count ("Continue · 2 selected"); (5) on a wrong multi-choice answer the reveal says "The correct answers were" and lists each correct option with its letter — `gradeAnswer` now returns `correctServedIndices` mapped through the shuffled option order and the answer route returns it (also fixed the route/runner key for `correctServedIndex`). Lesson topic rows now show `${pct}% completed` instead of "x of y questions".
- Why: Owner feedback — learners could confuse single and multiple choice; and the lesson page's "3 of 25 questions" reads better as a percentage.
- Verification: `npm run typecheck` clean; `npm test`: 673 pass / 0 fail; `npm run build` succeeds; deployed and verified live.

---

## 2026-12-29 - Daily challenge serve: retry once on cold-instance failure + rehearsal logs the error body

- Files: `src/app/api/daily-challenge/route.ts`, `scripts/rehearse-demo.mjs`
- What: The first `/api/daily-challenge` POST after each new deployment returned 500 once and worked on the next attempt (reproduced on both live rehearsals, right after the deploy). Wrapped the first `serveBurst` call in a single retry (400 ms delay) — `serveBurst` is find-or-create, so a retry is idempotent — and the rehearsal now logs the response body when the serve check fails so any recurrence shows whether it is our JSON error or a platform error.
- Why: Keep the first learner of a new deployment from seeing an error; get diagnostics if it recurs.
- Verification: `npm run typecheck` clean; `npm test`: 673 pass / 0 fail; `npm run build` succeeds; deployed; live rehearsal passed.

---

## 2026-12-29 - Mix question types in a round (all questions were coming up as multiple choice)

- Files: `src/lib/domain/types.ts`, `src/lib/domain/selection.ts`, `src/lib/services/supabase-lesson-repo.ts`, `src/lib/db/sql-lesson-repo.ts`, `src/lib/domain/domain.test.ts`
- What: The first round was dominated by multiple choice — all six `multi_choice` questions share difficulty 2 and the unseen-question score favours difficulty 2 for a new learner, so the score sort served all six multi-choice questions before any single choice. Added `questionType` to `QuestionRef` and the candidate queries (both repos), and stratified the new-question tier in `constructBurst` by question type, taking round-robin (score order kept within each type). An 8-question round on the demo bank now alternates single / multi / fill-blank / ordering (two of each); fallback order unchanged. Added a regression test.
- Why: Owner feedback — every question appeared as multiple choice.
- Verification: `npm run typecheck` clean; `npm test`: 674 pass / 0 fail (new test passes); `npm run build` succeeds; deployed and the served payload verified to mix types.

---

## 2026-12-29 - Type mix follow-up: fallback keeps the stratified order

- Files: `src/lib/domain/selection.ts`, `src/lib/domain/domain.test.ts`
- What: The first stratified attempt only fixed the new tier; all 25 demo questions sit in one topic, so the per-topic cap filled 2 slots there and the fallback (cap relaxation) still walked the score-sorted `unseen` array, serving all six multi-choice questions first again. The fallback now iterates `unseenMixed` (the type-stratified order). Added a regression test for the single-topic cap-fallback shape.
- Why: Owner feedback — all questions still appeared as multiple choice on the live demo.
- Verification: `npm run typecheck` clean; `npm test`: 675 pass / 0 fail; `npm run build` succeeds; deployed and the live served payload verified to mix types.

---

## 2026-12-29 - Tap-to-fill word chips (one word per blank) + cleaner ordering rows

- Files: `src/components/learner/DailyChallengeRunner.tsx`, `src/components/ui/Icons.tsx`, `src/lib/domain/question-types.ts`, `src/lib/services/learner-lessons.ts`, `src/app/globals.css`, `scripts/seed-demo.mjs`, `scripts/sync-demo-questions.mjs`, `scripts/shelf-space-questions.json`
- What: Fill-the-blank no longer uses a text input: the prompt renders inline with a dashed blank slot and a bank of tappable word chips (tap to fill, tap again to clear; one chip per blank; Continue stays gated until every blank is filled). The word bank comes from a new `choices` field on the fill-blank body (added to the type, the lesson question mapper, the seed and sync script, and synced into the demo DB). SS-05 is now a single-word answer: "The space our products occupy on a shelf is our share of ____." with choices shelf / stock / price (was "share of shelf"). Ordering got a proper UI: numbered rows as cards with round chevron up/down buttons (new ChevronDownIcon) and aria labels, replacing the raw "Move up / Move down" buttons. CSS for `.fill-prompt`, `.blank-slot`, `.word-bank`, `.word-chip` and `.order-list` / `.order-row` / `.order-pos` / `.order-text` / `.order-actions` / `.order-btn`.
- Why: Owner feedback — ordering looked clunky; fill-blank should be tap-to-fill word chips with single-word answers.
- Verification: sync ran (30 questions updated; all four fill-blank bodies carry single-word choices); `npm run typecheck` clean; `npm test`: 675 pass / 0 fail; `npm run build` succeeds; deployed and verified live.

---

## 2026-12-29 - Ordering by tap-to-rank (1-4) instead of move up/down

- Files: `src/lib/domain/lesson-session.ts`, `src/components/learner/DailyChallengeRunner.tsx`, `src/app/globals.css`, `src/lib/domain/lesson-session.test.ts`
- What: Ordering is now tap-to-rank: the choices render as cards in their served order; each tap assigns the next rank (1, 2, 3 ...) shown in a numbered circle; tapping a ranked choice removes it and the later ranks close up. The chevron up/down buttons and their CSS are gone (the `move_item` reducer action stays for compatibility). Instruction text is "Tap the choices in order — 1 to 4."; Continue stays disabled until every choice is ranked; a hint explains tap-to-rank and undo. The submitted `order` is the tap sequence, so grading is unchanged. Added a reducer test for `toggle_rank`.
- Why: Owner suggestion — asking the learner to rank the choices 1–4 is simpler and clearer than moving rows.
- Verification: `npm run typecheck` clean; `npm test`: 676 pass / 0 fail; `npm run build` succeeds; deployed; live rehearsal passed.

---

## 2026-12-29 - Completion routing to lessons + TRY/SHOW enforced on the path

- Files: `src/components/learner/DailyChallengeRunner.tsx`, `src/lib/services/learner-lessons.ts`, `src/components/learner/LessonIntro.tsx`, `src/app/courses/[id]/page.tsx`, `src/app/courses/[id]/show/page.tsx`, `src/app/courses/[id]/lessons/[lessonId]/page.tsx`
- What: (1) After the 8 questions the completion screen no longer says "Back to courses": it offers "Continue to the TRY" (primary, `/courses/[id]/try`) and "Back to lessons" (secondary, `/courses/[id]/lessons`); the runner's top back link is also "Back to lessons". (2) `loadLessonTopics` now returns `questionsDone`, `tryRequired` and `tryDone` per topic, and a topic is only `completed` once a real day's questions are done AND its TRY is submitted (the pre-course baseline marker in year 2000 does not count as a completed day). (3) The lesson topics list unlocks sequentially: a topic opens only when every earlier topic is complete, so the next topic stays locked until the TRY is done; the current topic shows "TRY required" between questions and TRY, and a "Start the TRY" button appears when the TRY is the next step. (4) The course hub cards label TRY/SHOW as REQUIRED/COMPLETED, and the SHOW card is locked ("Complete the TRY first to unlock the SHOW") until the TRY is in; the /show page enforces the same gate ("Do the TRY first" + link to the TRY). (5) The lesson page's already-completed fallback now reads "That's it for today. Nice work! Complete the TRY to unlock the next topic." with a "Continue to the TRY" button while the TRY is pending, and falls back to the final "Come back tomorrow for your next topic." copy once the TRY is in. Post-course assessment is NOT gated by the SHOW (owner ruling: parallel end-of-week activities).
- Why: Owner feedback — the completion screen should return to the lessons, and TRY/SHOW must be enforced steps on the logical path (after the day's questions the TRY is mandatory before the next topic).
- Verification: `npm run typecheck` clean; `npm test`: 676 pass / 0 fail; `npm run build` succeeds.
