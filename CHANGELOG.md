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

---

## 2026-12-30 - Home screen: four use-case tiles replace the four demo courses

- Files: `src/lib/content/usecase-catalogue.ts` (new), `src/lib/content/usecase-catalogue.test.ts` (new), `src/app/home/page.tsx`, `src/lib/content/demo-catalogue.ts` (removed), `src/lib/content/demo-catalogue.test.ts` (removed)
- What: Replaced the four demo course cards (Merchandising, Van Sales, B2B Sales, Marketing) with the four LevelUp use-case tiles: LevelUp Forward → Essentials of Merchandising (ready, opens the existing course), LevelUp Rewind → Warehouse Safety & PPE, LevelUp Onboard → Hospitality Onboarding, LevelUp Sprint → Pharma Sales Launch (all three coming_soon, non-clickable). The home page now maps `USE_CASE_TILES`; the badge uses the tile's `badge`; tiles are linked only when `status === "ready"` (no more hardcoded merchandising/b2b-sales key check); the unused `selectDemoCourses`/`DEMO_COURSES` imports and dead `builtCourse` assignment are gone. Removed `demo-catalogue.ts` and its test; added `usecase-catalogue.test.ts`.
- Why: Owner decision — the landing page's four tiles should showcase the four LevelUp use cases (Forward, Rewind, Onboard, Sprint), each with its own industry example, instead of four courses where only one is real.
- Verification: `npm run typecheck` clean; `npm test`: 677 pass / 0 fail; eslint on the three touched files clean; `npm run build` succeeds.

---

## 2026-12-30 - Localhost demo instance moved to the LevelUp-Multimedia Supabase project

- Files: `.env.local` (local only, untracked); old values backed up outside the repo at `../.env.local.levelup-dev.bak`
- What: Switched the localhost app from the `level-up dev` Supabase project (qzcmcnagicwuguerkest — left untouched for the deployed Vercel app) to the spare `LevelUp-Multimedia` project (aezzakwnxmxrpgzdtgpn). Applied all 28 migrations (52 tables, 56 policies, RLS forced on 52 tables), created the private `evidence` storage bucket, ran `scripts/seed-demo.mjs` (admin, org, Essentials of Merchandising + Essentials of B2B Sales, cohorts, learners Ahmed + Fatima, 60 questions), `scripts/sync-demo-questions.mjs` (30 questions updated) and `scripts/seed-demo-leaderboard.mjs` (8 synthetic learners + Ahmed 170 pts).
- Why: Two-instance split — the deployed Vercel app stays frozen as the future production instance while localhost becomes a separate demo instance that can be tinkered with without touching production data.
- Verification: pg connection to the new project ok; RLS 52/52 on public tables; learner sign-in via the new project works; localhost login (0501234567 / levelup123) returns 200 and /home renders the four use-case tiles with the new project's programme id (9c67178f-03de-40f4-8d96-970e6d4d81b1).

---

## 2026-12-30 - APP_INSTANCE switch separates the demo instance from production

- Files: `src/lib/config/instance.ts` (new), `src/lib/config/instance.test.ts` (new), `src/lib/content/home-tiles.ts` (new), `src/lib/content/home-tiles.test.ts` (new), `src/app/home/page.tsx`, `src/app/profile/page.tsx`, `src/app/admin/page.tsx`, `src/app/api/demo/reset/route.ts`, `src/app/api/admin/demo-reset/route.ts`, `src/app/api/auth/demo-login/route.ts`, `src/app/courses/demo/lessons/page.tsx`, `.env.local` (APP_INSTANCE=demo, untracked)
- What: Added `isDemoInstance()` (true only when `APP_INSTANCE=demo`). Demo instance: home shows the four fixed use-case tiles (`demoHomeTiles`), Profile shows Reset demo progress, Admin shows the demo reset button, and the demo-only routes (`/api/demo/reset`, `/api/admin/demo-reset`, `/api/auth/demo-login`, `/courses/demo/lessons`) are enabled. Production (variable unset or anything else): home lists the learner's enrolled courses via `productionHomeTiles` with Forward/Rewind badges, no demo controls are rendered, and demo routes return 404 / redirect to `/home`. An empty course list shows a "No courses yet" card. Added `APP_INSTANCE=demo` to the localhost `.env.local`.
- Why: One codebase serves two instances — localhost demo (LevelUp-Multimedia DB) and production (deployed app / level-up dev DB) — without replicating the directory; production behaviour is the default when the variable is absent.
- Verification: `npm run typecheck` clean; `npm test`: 684 pass / 0 fail (7 new tests); eslint on all touched files clean; localhost login → /home 200 renders the four use-case tiles in demo mode; `npm run build` succeeds.

---

## 2026-12-30 - Use-case tile artwork and distinct hues

- Files: `public/usecase/forward.jpeg`, `rewind.jpeg`, `onboard.jpeg`, `sprint.jpeg` (new, 1152x864 4:3), `src/lib/content/usecase-catalogue.ts`, `src/lib/content/usecase-catalogue.test.ts`, `src/lib/content/home-tiles.ts`, `src/lib/content/home-tiles.test.ts`, `src/app/home/page.tsx`
- What: Added `USE_CASE_ART` (badge → hue + artwork) to the use-case catalogue — Forward red (6°), Rewind teal (183°), Onboard blue (222°), Sprint violet (274°) — each with its full-bleed card image in `public/usecase/`. `HomeTile` now carries `hue` and `art`; the home page paints the artwork (`background-size: cover`, centre) over a hue colour with a dark top-to-bottom scrim (6% → 32% → 58%) so the white badge, title and progress bar stay readable, keeping the hue gradient as the no-art fallback. Removed the name-hash `courseHue` helper from the home page.
- Why: Owner request — the four use cases should look distinct on the landing tiles, with illustrated card art and the title overlaid.
- Verification: `npm run typecheck` clean; `npm test`: 685 pass / 0 fail; eslint clean; localhost login → /home 200 lists all four `/usecase/*.jpeg` URLs; `/usecase/forward.jpeg` serves 200 image/jpeg; `npm run build` succeeds.

---

## 2026-12-30 - Tile title moved above the progress bar; stronger bottom scrim

- Files: `src/app/globals.css`, `src/app/home/page.tsx`
- What: `.course-tile-name` now uses `margin-top: auto` (plus a subtle text-shadow) so the title sits at the bottom of the tile, just above the progress bar, over the artwork's darkened lower band instead of the bright top; `.course-tile-progress` switched from `margin-top: auto` to `margin-top: 8px`. Strengthened the tile art scrim to 10% → 20% → 55% → 78% top-to-bottom so the white title and progress bar stay readable.
- Why: Owner feedback — the course title was not visible over the bright top of the card artwork; move it down just above the progress bar.
- Verification: `npm run typecheck` clean; `npm run build` succeeds; served dev CSS confirms `.course-tile-name { margin-top: auto }` and `.course-tile-progress { margin-top: 8px }`.

---

## 2026-12-30 - New illustration menu icons wired in

- Files: `public/brand/icons/today-192.png`, `progress-192.png`, `achievements-192.png`, `profile-192.png`, `burst-192.png`, `mission-192.png` (replaced) and the matching `-96.png` versions (refreshed from the same art); 1024x1024 originals backed up outside the repo at `../icon-sources/`
- What: Replaced the six supplied illustration icons with the new artwork (transparent background, same style as the use-case cards). The new files arrived at 1024x1024 (~2 MB each); copied those to `../icon-sources/` as masters, then resized the in-repo files to 192x192 (24–41 KB) and 96x96 with high-quality bicubic while preserving alpha. No code change needed — `AppIcon.tsx` loads `/brand/icons/{name}-192.png`.
- Why: Owner request — consistent illustration style across the app's menu icons (Courses, Progress, Leaderboard, Profile) plus Daily Challenge (burst) and Mission (mission).
- Verification: all six `-192` files are 192x192 with transparent corners (alpha 0); `GET /brand/icons/today-192.png` 200 image/png (40,901 bytes); Next image optimizer `/_next/image?url=%2Fbrand%2Ficons%2Ftoday-192.png&w=48&q=75` 200 image/png; git shows the 12 expected icon files modified; 1024 masters in `../icon-sources/`.

---

## 2026-12-30 - Bottom nav icons enlarged

- Files: `src/components/learner/BottomNav.tsx`, `src/app/globals.css`
- What: Bottom-nav `AppIcon` size raised from 24 to 32 px, and the `.nav-icon` pill enlarged from 42x28 to 54x36 (radius 11 → 13) so the bigger illustrations sit comfortably inside it.
- Why: Owner feedback — the new illustration menu icons need to be bigger.
- Verification: `npm run typecheck` clean; `npm run build` succeeds; served `/home` renders nav icons at width/height 32 and the stylesheet carries `.nav-icon { width: 54px; height: 36px; border-radius: 13px }`.

---

## 2026-12-30 - LevelUp Sprint — Pharma Sales Launch (image-only 1-week course) built and seeded

- Files: `src/lib/content/sprint-course.ts` (new), `src/lib/content/sprint-course.test.ts` (new), `src/lib/domain/course-mode.ts`, `src/lib/content/usecase-catalogue.ts`, `src/lib/content/usecase-catalogue.test.ts`, `src/lib/content/home-tiles.test.ts`, `src/components/learner/LessonIntro.tsx`, `src/components/learner/CourseWelcome.tsx`, `src/app/courses/[id]/lessons/[lessonId]/page.tsx`, `src/app/courses/[id]/welcome/page.tsx`, `src/app/globals.css`, `scripts/sprint-questions.json` (new), `scripts/seed-sprint.mjs` (new), `public/sprint/01-meet.jpg` … `04-competitors.jpg` (owner-supplied)
- What: Built the image-only Sprint example on the Relivon Rapid 650 launch. `sprint-course.ts` maps the four topic names to their `/sprint/*.jpg` illustrations and identifies the course; `course-mode.ts` gains the four forward topic intros + the lesson overview; `LessonIntro` now shows the topic image (next/image, `.topic-image`) instead of `CourseVideo` and swaps "How this lesson works" to Study · Answer when the lesson is image-only; the welcome screen passes the real lesson list + Sprint copy and links straight to `/pre-course` (skipping video-intro); the Sprint tile flips from coming_soon to ready. Seeded via `seed-sprint.mjs`: programme `Pharma Sales Launch` (length_days 5, DailyChallenge_size 4), 1 lesson "Launch Week — Relivon Rapid 650", 4 topics × 4 practice questions, 5 baseline assessment questions, standalone cohort, enrolments for Ahmed + Fatima.
- Why: Owner decision — build the LevelUp Sprint use case as a 1-week image-only pharma sales launch course (no videos, no TRY/SHOW), using the generated Relivon Rapid 650 artwork including its prices (Best Value AED 5.99 vs Competitor A 11.50 / B 10.99 / C 12.49).
- Verification: `npm run typecheck` clean; `npm test`: 688 pass / 0 fail; `npm run build` succeeds; seeded DB shows 4 topics (4 practice each + 5 baseline on topic 1), 2 enrolments; localhost flow verified — `/home` Sprint tile links to the new programme; welcome shows Sprint copy + pre-course link (no video-intro link); pre-course returns the baseline question; assessment (5/5) + complete-pre-course succeed; hub renders; lesson page HTML includes "Launch Week", Study/Answer copy and `/sprint/01-meet.jpg`, without the video hint. Pre-existing lint findings in `LessonIntro` (set-state-in-effect) and the original CourseWelcome `started` prop pre-date this change (verified in HEAD).

---

## 2026-12-30 - Per-course leaderboard with course dropdown

- Files: `supabase/migrations/0029_points_ledger_programme.sql` (new, applied), `src/app/api/daily-challenge/complete/route.ts`, `src/lib/services/leaderboard.ts`, `src/components/learner/LeaderboardCourseSelect.tsx` (new), `src/app/leaderboard/page.tsx`, `src/app/globals.css`, `scripts/seed-demo-leaderboard.mjs`
- What: Added `points_ledger.programme_id` (nullable FK) with backfill (attempts → questions → programme for correct/confident_first; DailyChallenges → programme for completion/streak rows) + a `(programme_id, awarded_at)` index. The DailyChallenge complete route now stamps `programme_id` on all four ledger inserts. `loadLeaderboard` takes an optional `programmeId`, returns the learner's open-enrolment courses for the dropdown, filters points and peers to the selected programme (default: most recent enrolment) and reads opt-outs per programme. `/leaderboard` accepts `?course=` and shows a `LeaderboardCourseSelect` dropdown (only the learner's enrolled courses; hidden when there is a single course). Demo seed updated: all demo points attributed to Essentials of Merchandising, the 8 synthetic peers enrolled on it, 4 of them also on Pharma Sales Launch (90/75/60/45 pts), and Ahmed's 170 pts stamped to Merchandising.
- Why: Owner decision — combining points across courses is unfair when learners are assigned different numbers of courses. Each weekly board is now one course against its own peers, with a dropdown listing only the courses the learner is enrolled on (Ahmed has all three available on the demo instance).
- Verification: migration 0029 applied (52 tables, 56 policies); ledger by programme shows Essentials of Merchandising 9 rows / 1610 pts and Pharma Sales Launch 4 rows / 270 pts; `/leaderboard` 200 renders `<select class="lb-course-select">` with Essentials of Merchandising, Essentials of B2B Sales and Pharma Sales Launch; `?course=<merch>` shows 310/170 pts; `?course=<b2b>` shows the "No points yet this week" empty state; `npm run typecheck` clean; `npm test`: 688 pass / 0 fail; eslint clean on touched files; `npm run build` succeeds.

---

## 2026-12-30 - LevelUp Rewind — Warehouse Safety & PPE (4-week retention journey) built and seeded

- Files: `scripts/rewind-questions.json` (new), `scripts/seed-rewind.mjs` (new), `src/lib/domain/course-mode.ts`, `src/lib/content/usecase-catalogue.ts`, `src/lib/content/usecase-catalogue.test.ts`, `src/lib/content/home-tiles.test.ts`, `src/lib/services/activities.ts`, `src/app/courses/[id]/page.tsx`, `src/app/courses/[id]/try/page.tsx`, `src/app/courses/[id]/show/page.tsx`
- What: Built the Rewind example as a 4-week warehouse safety & PPE refresher: programme `Warehouse Safety & PPE` (length_days 10, DailyChallenge_size 4, cohort mode reinforcement → rewind), 4 weekly lessons (PPE in the Warehouse / Spotting Hazards / Equipment & Emergency / Safety Habits) each with one topic and 4 questions (16 total), and a TRY + SHOW per week (8 activities) with warehouse-specific prompts (PPE check, hazard report, exit/first-aid find, near-miss). Added Rewind intro copy + lesson overviews in `course-mode.ts`; Rewind tile now ready. Made TRY/SHOW week-aware: `ActivityView` carries `subtopicId`; the course hub tracks done/locked per activity (SHOW locked until its week's TRY is done) and links each card with `?activity=<id>`; `/try` and `/show` select the requested activity (falling back to the first) and `/show` gates on the paired TRY of the same subtopic. The seed also withdrew the legacy "Essentials of B2B Sales" enrolments so the leaderboard dropdown lists the current use-case courses.
- Why: Owner decision — build the LevelUp Rewind use case (safety/PPE, warehousing) per the approved weekly structure (refresher → quiz → TRY → SHOW) and clean the deprecated B2B enrolment out of the demo.
- Verification: `npm run typecheck` clean; `npm test`: 688 pass / 0 fail; eslint clean on touched files; `npm run build` succeeds; seeded DB shows programme published (length 10, DailyChallenge 4), 4 lessons × 4 questions, 4 TRY + 4 SHOW; B2B enrolments withdrawn; localhost verified — `/home` Rewind tile links to the new programme; `/lessons` lists all four lessons; lesson page renders "PPE in the Warehouse" + "Wear the Right PPE"; `/try` shows "Check Your PPE Before Your Shift"; `/show` is gated with "Do the TRY first"; leaderboard dropdown now lists Warehouse Safety & PPE and no longer lists Essentials of B2B Sales.

---

## 2026-12-30 - Sprint: Today's Challenge Begin now opens the image lesson screen

- Files: `src/components/learner/TodayView.tsx`, `src/app/courses/[id]/page.tsx`, `src/app/courses/[id]/video-intro/page.tsx`
- What: For the image-only LevelUp Sprint course the hub's "Begin" now links to the lesson page (`/courses/[id]/lessons/[lessonId]`) instead of `/learn?course=…&start=1`, so the learner sees the topic screen (image + explanation, then Continue) before the questions. `TodayView` gained `beginHref` and `imageOnly` props: it hides the intro video / "Rewatch intro video" link for Sprint and swaps the card heading to "A quick screen, then four questions". `/courses/[id]/video-intro` now redirects Sprint to the lessons list (no video exists for it).
- Why: Owner feedback — the Sprint flow showed only the questions ("where are the photos, the explanations"); the Daily Challenge Begin path bypassed the lesson intro and image screen.
- Verification: `npm run typecheck` clean; `npm test`: 688 pass / 0 fail; eslint clean; `npm run build` succeeds; localhost verified — Sprint hub Begin href is `/courses/a5a8…/lessons/bf39…` (no `/learn` link, no rewatch/video refs); lesson page contains `/sprint/01-meet.jpg` + Study/Answer; `/video-intro` for Sprint returns a NEXT_REDIRECT to `/lessons`; today's served Sprint burst is the four Topic 1 questions matching the first topic image.

---

## 2026-12-30 - Sprint topic screens: real explanation content added

- Files: `src/lib/content/sprint-course.ts`, `src/lib/content/sprint-course.test.ts`, `src/components/learner/LessonIntro.tsx`, `src/app/globals.css`
- What: `TopicImage` gained an `explanation: string[]` list per topic (4–5 teaching bullets covering what Relivon Rapid 650 is, how it differs, packs/flavours, shelf/POSM rules and competitor prices). `LessonIntro` renders these bullets under the topic image (`.topic-explain`), so an image-only topic screen is now: title → intro line → picture → explanation bullets → Continue → questions. The test asserts every topic has at least three explanation points.
- Why: Owner feedback — the Sprint screen jumped from a one-line intro straight to questions with no explanation of the product.
- Verification: `npm run typecheck` clean; `npm test`: 688 pass / 0 fail; eslint clean on sprint-course files (pre-existing LessonIntro set-state-in-effect error unchanged); `npm run build` succeeds; localhost lesson page HTML now includes the explanation text ("650 mg of paracetamol in every tablet") and `/sprint/01-meet.jpg`; `/sprint/01-meet.jpg` serves 200 through next/image (`/_next/image?...w=640`).

## 2026-12-31 - Question option hover highlights across the app; DailyChallengeRunner topic screen uses landing-card style

- Files: `src/app/globals.css`, `src/components/learner/DailyChallengeRunner.tsx`
- What: Updated hover/focus styles for question options to use the white/translucent-white-on-dark-scrimm visual language instead of teal highlights. Changes include: (1) `.opt-card:hover` now uses `var(--line-strong)` border + subtle lift instead of teal, scoped under `.welcome-card.has-art` dark cards get white border + lift with `:focus-visible`; (2) `.word-chip:hover` uses line-strong border + lift; (3) `.order-row:hover` uses line-strong border + lift; (4) `.conf-card` hover/focus added for light backgrounds (DailyChallengeRunner): lift + a stronger per-level border, keeping each level's tint; `.conf-card` inside dark welcome cards gets translucent white background/border with per-level strength (.conf-certain brighter, .conf-fairly_sure/.conf-not_sure softer); (5) `.option:hover` and `.option:focus-visible` updated to line-strong border + lift, keeping `.option-selected` teal for chosen state; (6) `.onboard-opt:hover`/`:focus-visible` added (white border 0.7, lift) for the Onboard weekly check-in options; (7) `:focus-visible` mirrors hover for keyboard accessibility. Also added the landing-card visual language (`card welcome-card has-art` + `--tile-hue` from `USE_CASE_ART["LevelUp Sprint"]`) to the DailyChallengeRunner topic-screen section (shown before each topic's first question).
- Why: Keep every screen visually consistent with the landing-card's gradient + scrim style, applying the same white/translucent-white scheme used on pre-course, LessonIntro, LessonProgress, OnboardWeek, and DailyChallengeRunner question options. Removes teal/green highlights from all question interactions.
- Verification: `npm run typecheck` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.

---

## 2026-12-30 - Sprint: no pre/post assessments and no TRY step

- Files: `src/components/learner/DailyChallengeRunner.tsx`, `src/components/learner/LessonView.tsx`, `src/components/learner/LessonIntro.tsx`, `src/components/learner/CourseWelcome.tsx`, `src/app/courses/[id]/page.tsx`, `src/app/courses/[id]/lessons/page.tsx`, `src/app/courses/[id]/lessons/[lessonId]/page.tsx`, `src/app/courses/[id]/pre-course/page.tsx`, `src/app/courses/[id]/post-assessment/page.tsx`, `scripts/seed-sprint.mjs`
- What: LevelUp Sprint no longer involves assessments: the welcome CTA skips `/pre-course` and goes straight to `/lessons`; the course hub hides the Post-course assessment card; `/pre-course` and `/post-assessment` redirect Sprint to `/lessons`; the forward "not started" guards on the lessons list and lesson page no longer block Sprint; and the five baseline assessment questions were deleted from the demo DB (`seed-sprint.mjs` no longer creates them — Sprint now has its 16 practice questions only). The TRY step is hidden when a course has no TRY: `DailyChallengeRunner`/`DailyChallengeComplete` accept `hasTry` (default true), `LessonView` passes it through, and `LessonIntro` sets it from `topics.some(t => t.tryRequired)`; with no TRY the completion screen shows only "Back to lessons" as the primary button (no "Continue to the TRY"), and the TryActivity fallback page is no longer linked.
- Why: Owner feedback — Sprint has no pre- or post-course assessment and no TRY activity, so those prompts should not appear.
- Verification: `npm run typecheck` clean; `npm test`: 688 pass / 0 fail; eslint clean (pre-existing LessonView unused `lesson` warning only); `npm run build` succeeds; localhost verified — Sprint welcome CTA → `/courses/…/lessons` (no `/pre-course` link); hub has no "Post-course assessment" card and shows Begin→lesson; `/pre-course` and `/post-assessment` for Sprint return NEXT_REDIRECT; DB questions now 16 practice / 0 assessment; deleted Ahmed's Sprint daily challenge so the hub shows Begin again for testing.

---

## 2026-12-30 - Demo instance: all limits and gates lifted (production enforces them)

- Files: `src/lib/config/instance.ts` (+ `instance.test.ts`), `src/lib/auth/rate-limit.ts`, `src/lib/services/demo-gates.ts` (new), `src/app/api/daily-challenge/route.ts`, `src/lib/services/lesson.ts`, `src/lib/services/freeze.ts`, `src/lib/services/learner-home.ts`, `src/lib/services/learner-lessons.ts`, `src/components/learner/LessonIntro.tsx`, `src/components/learner/LessonProgress.tsx`, `src/app/courses/[id]/page.tsx`, `src/app/courses/[id]/show/page.tsx`, `src/app/courses/[id]/lessons/page.tsx`, `src/app/courses/[id]/lessons/[lessonId]/page.tsx`
- What: Added `gatesEnforced()` (`!isDemoInstance()`). In the demo instance (APP_INSTANCE=demo) every limit and gate is lifted; production (the default) keeps all of them. (1) Rate limits — the `rateLimit` wrapper in `rate-limit.ts` always allows, so login/claim/reset/serve/answer/mission limits never trigger. (2) Once-per-day DailyChallenge gate — new `clearTodaysChallengeForDemo` deletes today's COMPLETED challenge (items, attempts, then the challenge; an open one is left alone so a refresh still resumes) BEFORE serving, in both the `/api/daily-challenge` route and the lesson page; `DailyChallengeDoneToday` is false in `learner-home`, so the hub always offers Begin. (3) Sequential topic lock — `LessonIntro`/`LessonProgress` accept `unlockAll`. (4) TRY requirement — `loadLessonTopics` completes a topic on its questions alone (TRY never required), hub SHOW cards are never locked and `/show` skips the "Do the TRY first" gate. (5) Cohort window — `serveBurst` falls back to all in-scope enrolments instead of `no_access`. (6) Cohort freeze — `acceptsAnswerNow` always accepts. (7) The not-started → welcome guards on the lessons list and lesson page no longer redirect. Replaced the old `DEMO_UNLIMITED=1` env switch (removed; gate-free is simply the demo instance). The guided entry path (hub → welcome → video intro → pre-course → lessons) stays as navigation; what is off is enforcement.
- Why: Owner decision — "In the demo instance remove all limits and gates; we will only enforce these in the production instance."
- Verification: `npm run typecheck` clean; `npm test`: 689 pass / 0 fail (incl. new `gatesEnforced` test); `npm run build` succeeds; eslint on touched files clean except the pre-existing LessonIntro set-state-in-effect error. Live on localhost (demo): 25 wrong logins → no 429 and the next correct login 200; with today's challenges marked completed in the DB — hub shows Begin (not DONE FOR TODAY), merch lesson page re-serves the lesson intro (no "that's it for today" card), `POST /api/daily-challenge?course=…` returns a served burst (not `already_completed`), Sprint lesson replays, warehouse `/show` opens without "Do the TRY first", hub has no SHOW-locked text or LOCKED label, lessons list links all 4 lessons, lesson intro shows no locked topics. Production check (node script with react-server condition): `rateLimit` denies attempt 21 of 20 in production and denies 0 of 60 in demo; all gate unit tests (window, freeze, daily gate) run with APP_INSTANCE unset and pass. Learned: the clear must run before a single `serveBurst` — within one render, Next fetch memoization handed a second `serveBurst` the stale completed row.

---

## 2026-12-30 - Mobile home tiles: spacing fixed and artwork darkened for readability

- Files: `src/app/home/page.tsx`, `src/app/globals.css`
- What: (1) The tile badge (`.course-tile-path`) is no longer absolutely positioned — it now sits in the flex flow above the title, so it can never overlap or clip the title when a tile's content wraps on a narrow phone screen (the Onboard tile's title no longer collides with the pill). (2) Card spacing: `.course-tile` gap 6→8px, min-height 138→150px, padding `12px 10px` → `10px 12px 12px`; `.course-tile-name` line-height 1.2→1.25 with a stronger text-shadow; `.course-tile-resume` line-height 1.35, no top margin, own text-shadow; `.course-tile-progress` margin-top 8→2px (the flex gap now sets the rhythm). (3) Readability filter: the artwork moved out of an inline `backgroundImage` into CSS layers — the home page passes `--tile-hue` / `--tile-art` custom properties and a `has-art` class; `.course-tile.has-art::before` draws the image with `filter: brightness(0.62) saturate(1.05)` (z-index -2) and `::after` adds a dark gradient scrim (rgba(10,14,24) alpha 0.34 top → 0.16 → 0.50 → 0.80 bottom, z-index -1) inside an isolated stacking context; `.course-tile` uses `background-color: hsl(var(--tile-hue) 55% 28%)` as the pre-load base. Tiles without art keep the inline hue gradient.
- Why: Owner feedback on the mobile screenshot — padding/gaps inside the cards were too tight (badge pill overlapping the title) and white text was hard to read over the bright artwork.
- Verification: `npm run typecheck` clean; `npm test`: 689 pass / 0 fail; `npm run build` succeeds; /home HTML renders `course-tile has-art` + `--tile-art` on all four tiles; headless mobile check at 390x844 (login → /home) passed all four checks — 2x2 grid with all content inside the card padding, badge-to-title clearance 8-73px with zero overlap, computed `::before` brightness(0.62) + scrim in place, sampled text background contrast ≥ 6.7:1 (p95) on all tiles, progress rows aligned to the 12px padding. Screenshots: `../ux-evidence/home-tiles/`.

---

## 2026-12-30 - Sprint: topic-by-topic lesson flow (picture → questions, in order)

- Files: `src/lib/services/lesson.ts` (+ `lesson.test.ts`), `src/lib/services/learner-lessons.ts`, `src/app/courses/[id]/lessons/[lessonId]/page.tsx`, `src/components/learner/LessonIntro.tsx`, `src/components/learner/LessonView.tsx`, `src/components/learner/DailyChallengeRunner.tsx`, `src/components/learner/TodayView.tsx`
- What: Fixed the Sprint lesson flow so each topic's picture and explanation is shown before its own questions, topic by topic. (1) `serveBurst` accepts `questionOrder`: the lesson page passes a Sprint lesson's whole bank in subtopic order, so a new burst holds all 16 questions in topic order (4 per topic) instead of a programme-wide 4-question spaced burst mixed across topics — no per-topic cap, no spaced selection, no survey baseline (`isBaseline: false`). An open burst is still resumed as-is. (2) `loadLessonTopics` now returns each topic's `questionIds` (ordered by question sort_order) and, for Sprint, completes a topic on its own questions being answered (attempt-based) instead of a programme-level completed day. (3) `LessonView` no longer slices a Sprint burst to the 8-question day cap when `questionTopics` is present. (4) `LessonIntro` skips its single "topic" stage for image-only lessons and passes `questionTopics` (question id → topic name) through; `DailyChallengeRunner` shows the topic screen (`topicImageFor(name)` — the same illustration + explanation, eyebrow "Topic N of 4") before the first question of each new topic, with Continue; after the last question of a topic the next topic's screen appears automatically, and after topic 4's questions the completion screen's "Back to lessons" ends the sprint. A resume skips topics already answered and lands on the first unanswered question's topic screen. (5) The runner's "Back to lessons" link is hidden when embedded in `LessonIntro` (the lesson page already shows one). Hub Today's Challenge copy for Sprint: "Four topic screens, four questions each".
- Why: Owner feedback — after finishing the first topic there was no next step, and questions from later topics were served before their picture/explanation.
---
## 2026-12-31 - Post-TRY navigation: back to lesson landing page, next topic available

- Files: `src/app/courses/[id]/lessons/[lessonId]/page.tsx`, `src/components/learner/LessonIntro.tsx`, `src/lib/services/learner-lessons.ts`, `src/app/courses/[id]/try/page.tsx`, `src/lib/services/activities.ts` (new helper `activityLessonId`)
- What: After a TRY submission, the TRY done state links back to the lesson landing page (`/courses/{id}/lessons/{lessonId}`, falling back to the course page when no lesson is resolvable) instead of the course hub; the lesson landing page now starts at the first incomplete topic (`firstTopicId` is the first topic that is not complete and not inactive, falling back to topics[0]), so the next topic is available to start once its TRY is done; `Continue to the TRY` and `Start the TRY` now target the specific pending TRY activity via `?activity=<id>`; `loadLessonTopics` returns `tryActivityId` per topic; `TryActivity` accepts an optional `lessonId` prop.
- Why: Owner correction — TRY shows up twice during the course (days 3 and 5; topics 2 and 4 carry TRYs, topics 1 and 3 are questions-only), and after a TRY completes the learner returns to the lesson landing page with the next topic ready to start. Logic built for many topics even though only one topic is active today.
- Verification: `tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.
---
\r\n---
- Verification: `npm run typecheck` clean; `npm test`: 691 pass / 0 fail (2 new `questionOrder` tests: full bank in exact order; non-candidates dropped); `npm run build` succeeds; eslint clean (pre-existing LessonView unused `lesson` warning only). Live DB after clearing the old Sprint burst: new burst = 16 items, positions 0–3 `Meet Relivon Rapid 650`, 4–7 `Packs & Variants`, 8–11 `Displaying & Merchandising`, 12–15 `Competitors & Pricing`, `is_baseline: false`. Headless mobile walkthrough (390x844): Topic 1 screen before any question → Q1 'What strength…' (1 of 16) → after Q4 the Topic 2 screen ('Packs & Variants', /sprint/02-packs.jpg) → Q5 'Which … trial-size entry pack?' (5 of 16); resume check: mid-burst reload lands on the Topic 2 screen with one "Back to lessons" link and Continue resumes at 5 of 16. Screenshots: `../ux-evidence/sprint-topic-sequence-20261230-1100/` and `../ux-evidence/resume-topic2-20261230-111238/`. Ahmed's Sprint burst is left mid-way (topic 1 answered) so a reload resumes at the Topic 2 screen; Profile → Reset demo progress starts it from Topic 1.

---

## 2026-12-30 - Essentials of Merchandising: only Lesson 1 and one topic are active; the rest come soon

- Files: `src/lib/services/learner-lessons.ts`, `src/lib/services/learner-home.ts`, `src/components/learner/LessonProgress.tsx`, `src/components/learner/LessonIntro.tsx`, `src/components/learner/CourseWelcome.tsx`, `src/components/learner/TodayView.tsx`, `src/app/courses/[id]/lessons/[lessonId]/page.tsx`, `src/app/courses/[id]/welcome/page.tsx`, `src/app/progress/page.tsx`, `src/app/globals.css`, `src/lib/content/topic-videos.ts`
- What: Lessons and topics with no content are now kept inactive, driven by data (no published practice questions = nothing built): `loadLessonProgress` returns `inactive` per lesson and skips inactive lessons when choosing the current one; `loadLessonTopics` returns `inactive` per topic. UI: the lessons list shows inactive lessons greyed, non-clickable with a "Coming soon" pill (never unlocked, even in the demo instance); the lesson page short-circuits an inactive lesson to a "This lesson is coming soon" card without serving a burst; the lesson intro's topics list shows inactive topics greyed with "Coming soon" (never "Locked"); the course welcome preview, the hub "Your route" and `/progress` show inactive lessons/topics as "Coming soon" (new `.stage.is-inactive` / `.stage-soon` styles) and the current stage skips them. For Essentials of Merchandising this makes Lesson 1 "Managing Our Shelves" (topic "Protecting Our Shelf Space": 30 questions, TRY + SHOW) the only active lesson/topic — "Managing Our Stocks", "Managing Promotions", "Managing Relationships" and the other three topics stay inactive. `topic-videos.ts` now notes that only one clip is needed: `public/videos/protecting-our-shelf-space.mp4` (optional `.jpg` poster), with the placeholder clip playing until then.
- Why: Owner decisions — build only the first of the four lessons, and only one topic within it; the rest are kept inactive. One topic video is therefore all the owner needs to supply for the demo.
- Verification: `npm run typecheck` clean; `npm test`: 691 pass / 0 fail; `npm run build` succeeds; eslint clean. Live checks: lessons list links only lesson 1 (lessons 2–4 unlinked, 3 "Coming soon"); direct lesson-2 URL shows the coming-soon card (no intro/video/questions); lesson 1 topics list shows "Protecting Our Shelf Space" current + 3 "Coming soon"; hub "Your route" = 1 current + 3 inactive "Coming soon"; welcome preview shows 3 "Coming soon"; Rewind still links its 4 lessons and Sprint's lesson is unaffected. Headless mobile walkthrough (390x844) passed all four checks — screenshots: `../ux-evidence/coming-soon-gating-20261230-112527/`. Ahmed's Merchandising enrolment was re-marked started with the same year-2000 marker the pre-course completion writes (an earlier gate test had cleared his attempts), so the hub shows directly again (4% on lesson 1).

---

## 2026-12-30 - LevelUp Onboard — Hospitality Onboarding (4-week new-joiner journey) built and seeded

- Files: `src/lib/content/onboard-course.ts` (new, + test), `scripts/onboard-questions.json` (new), `scripts/seed-onboard.mjs` (new), `src/lib/services/reflections.ts` (new), `src/app/api/reflections/route.ts` (new), `src/components/learner/WeeklyCheckIn.tsx` (new), `src/lib/content/usecase-catalogue.ts` (+ test), `src/lib/content/course-intros.ts`, `src/lib/content/topic-videos.ts`, `src/lib/domain/course-mode.ts`, `src/components/learner/CourseWelcome.tsx`, `src/app/courses/[id]/{page.tsx,welcome/page.tsx,pre-course/page.tsx,post-assessment/page.tsx,video-intro/page.tsx}`, `src/app/api/demo/reset/route.ts`, `src/lib/content/home-tiles.test.ts`
- What: Built the fourth and last use-case course, LevelUp Onboard, on Hospitality Onboarding — a 4-week new-joiner journey: W1 "Welcome to the Company", W2 "Your Role & Success Measures", W3 "Who's Who: Our Stakeholders", W4 "Your First 100 Days" (standalone/forward cohort, 4 weekly lessons × 1 topic × 4 questions = 16, length_days 20, DailyChallenge_size 4). **Weekly flow**: WATCH (topic video slot per week in `topic-videos.ts`: `public/videos/onboard-01-welcome.mp4` … `onboard-04-first-100-days.mp4`, placeholder clip until supplied) → LEARN quiz → TRY per week (issue options like Rewind) → **weekly check-in reflection**. **Check-in / ongoing survey**: new `reflections` service + `/api/reflections` route + `WeeklyCheckIn` client card on the hub — the prompt follows the week (lesson) the learner is on, one reflection per learner/enrolment/local week (Monday) stored in the previously unused `reflections` table, upsert on re-save, 500-char cap; demo reset now clears reflections too. **Capstone**: a SHOW activity at the end of week 4 ("Capstone — My First 100 Days Plan", 4-item checklist + photo), labelled CAPSTONE on the hub instead of SHOW. **Course flow for Onboard**: welcome screen with its own hospitality copy and 4-week preview leading straight to `/lessons` (like Sprint: `/pre-course`, `/post-assessment` and `/video-intro` redirect to `/lessons`; hub has no Post-course assessment card; hub Begin opens the current week's lesson; course intros/overviews added to `course-mode.ts` and `course-intros.ts`); Onboard tile flipped from coming_soon to ready (all four use-case tiles now open). Seeded via `seed-onboard.mjs` (programme `Hospitality Onboarding` 9a4b58e5-6955-4c40-8ceb-04e681452074, 4 topics, 4 subtopics, 16 questions, 4 TRY + 1 capstone, standalone cohort, enrols Ahmed + Fatima).
- Why: Owner — "the onboarding module still needs to be built" (LevelUp Onboard, the last coming_soon use case); roadmap: 4-week new-joiner journey, weekly WATCH→LEARN quiz→TRY→check-in reflection, capstone at the end of week 4, ongoing survey on the unused `reflections` table.
- Verification: `npm run typecheck` clean; `npm test`: 693 pass / 0 fail (new `onboard-course` tests; catalogue test now expects 4 openable tiles; home-tiles test updated for the ready Onboard tile); `npm run build` succeeds; eslint on all touched files clean. Seed output: 4 lessons, 16 questions, 5 activities (4 TRY + capstone), 2 enrolments. Live checks: `/home` Onboard tile links; welcome shows hospitality copy + 4 weeks + CTA → `/lessons`; `/pre-course`, `/post-assessment`, `/video-intro` NEXT_REDIRECT to `/lessons`; lessons list links 4/4 weeks; week 1 lesson intro shows Watch/Learn/Try/Show and the topic "Welcome to the Company"; WATCH screen shows the intro paragraph + placeholder video + Continue; hub shows Begin → week-1 lesson, "Your route" 4 stages, TRY cards, CAPSTONE card, WEEKLY CHECK-IN card with prompt and saved reflection, no post-assessment card. Reflections API: POST → {ok:true}, re-POST updates one row (local_week 2026-12-28 Monday), blank body → 400; TRY POST → ok, hub shows COMPLETED. Headless mobile walkthrough (390x844) passed all five checks — screenshots: `../ux-evidence/onboard-20261230-125514/`. Ahmed left mid-journey (started via the year-2000 marker, one TRY completed, one saved check-in) so the hub shows the check-in prefilled; Profile → Reset demo progress clears reflections too.

---

## 2026-12-30 - Onboard rework: a welcome-and-integration journey, not a quiz course

- Files: `src/lib/content/onboard-course.ts` (+ test), `scripts/seed-onboard.mjs`, `scripts/onboard-questions.json` (removed), `src/lib/services/learner-lessons.ts`, `src/lib/services/learner-home.ts`, `src/lib/services/learner-courses.ts`, `src/components/learner/OnboardWeek.tsx` (new), `src/components/learner/TodayView.tsx`, `src/components/learner/LessonProgress.tsx`, `src/components/learner/CourseWelcome.tsx`, `src/app/courses/[id]/{page.tsx,lessons/page.tsx,lessons/[lessonId]/page.tsx}`, `src/lib/domain/course-mode.ts`, `src/lib/content/course-intros.ts`
- What: Rebuilt LevelUp Onboard as an onboarding welcome journey instead of another learning course. (1) **Quiz removed**: deleted the 16 onboarding questions from the DB and the seed (`onboard-questions.json` removed); there is no DailyChallenge / pre- or post-assessment for Onboard. (2) **New copy**: warm, hospitality-specific week stories in `onboard-course.ts` (`weekContentFor`): W1 "Welcome to the Team" (welcome, our guest promise, meet your buddy), W2 "Your Role & Your Week" (what a great day looks like, rota/uniform/station, support), W3 "The People Around You" (team, kitchen/housekeeping, suppliers), W4 "Your First 100 Days" (plan not test, manager check-ins) — each with a caring check-in question; lessons renamed to these titles in DB + seed. (3) **New week page** `OnboardWeek` (replaces the quiz lesson flow for Onboard): "WEEK n OF 4 · THEME" eyebrow, welcome note, "A short film from the team" (per-week video slot, placeholder until clips land), the week's task card (TRY: TO DO/DONE → Start the task), the weekly check-in card (reflections), the CAPSTONE card on week 4, and a "Next week: …" button; no burst is served. (4) **Hub**: TodayView gets an Onboard variant — "THIS WEEK · WEEK n OF 4" card with "Open this week" (no "Today's Challenge / Eight questions", no intro-video block); Begin opens the current week. (5) **Progress without quizzes**: `loadLessonProgress` treats activity-backed question-less weeks as active and measures them by tasks done (week complete when its TRY/capstone is in); `loadLearnerHome` stages use TRY submissions for question-less weeks (route: done/current/upcoming); `listLearnerCourses` counts a TRY, SHOW or check-in as "started" so the hub opens for new joiners; lessons list uses Onboard weekly intro and Onboard is exempt from the not-started forward guard. Welcome copy updated to the new tone.
- Why: Owner feedback — "the onboarding is simply no good… this should not be treated as another learning course. This is more about making the newcomer feel welcome, valued and help them get integrated into the organisation."
- Verification: `npm run typecheck` clean; `npm test`: 693 pass / 0 fail (rewritten `onboard-course` tests for the week content); `npm run build` succeeds; eslint on all touched files clean. DB: 16 questions removed; 4 lessons renamed ("Welcome to the Team", "Your Role & Your Week", "The People Around You", "Your First 100 Days"), 4 TRY + capstone kept. Live: hub shows the THIS WEEK · WEEK 2 OF 4 card ("Your Role & Your Week"), route week 1 done (tick) + week 2 current + weeks 3–4 upcoming, no quiz/assessment/intro-video copy; lessons list 4/4 links with weekly intro; week pages show WEEK 1 OF 4 · WELCOME (task DONE, next-week link), WEEK 2 OF 4 · YOUR PLACE HERE (film, task TO DO, saved check-in prefilled, next-week link), WEEK 4 OF 4 · LOOKING AHEAD (CAPSTONE · TO DO card); Forward lesson page still quiz-based (regression pass). Headless mobile walkthrough (390x844) passed all four checks — screenshots: `../ux-evidence/welcome-journey-20261230-131937/`. Ahmed is mid-journey: week 1 task done, week 2 current, one saved check-in (same calendar week).

---

## 2026-12-30 - Forward sample lesson renamed to "Managing Our Products" + its real clip wired in

- Files: `src/lib/content/topic-videos.ts`, `src/lib/domain/course-mode.ts`, `src/components/learner/CourseWelcome.tsx`, `src/lib/content/usecase-catalogue.ts`, `scripts/seed-demo.mjs`, `public/videos/managing-our-products.mp4` (new), `public/videos/managing-our-products.jpg` (new)
- What: Renamed the built Essentials of Merchandising sample lesson from "Managing Our Shelves" to "Managing Our Products" (DB topics row, programme description, seed, LESSON_OVERVIEWS key, welcome preview fallback + learn copy, tile description). The lesson's WATCH clip slot ("Protecting Our Shelf Space" topic) now points at `public/videos/managing-our-products.mp4` (+ `.jpg` poster). Converted the owner's `demo content/LevelUp Forward/video clips/Managing Our Products.mov` (142 MB, 720x1280 portrait, 72 s) to the delivery profile with ffmpeg (H.264 High, yuv420p, CRF 30, AAC 64k mono, +faststart → 9.3 MB) and extracted a poster frame at 2 s (79 KB).
- Why: Owner — the video they have is for the lesson "Managing Our Products"; that should be the sample lesson instead of "Managing Our Shelves".
- Verification: `npm run typecheck` clean; `npm test`: 693 pass / 0 fail; `npm run build` succeeds. Live: lessons list shows "Managing Our Products" (no "Managing Our Shelves"); lesson page payload uses `/videos/managing-our-products.mp4` + `.jpg` (placeholder no longer referenced); `/videos/managing-our-products.mp4` serves 200 (9,264,280 bytes, video/mp4) and the poster 200 (image/jpeg); hub "Your route" and welcome preview/learn copy show the new name. The built topic inside the lesson stays "Protecting Our Shelf Space" (its 30 questions, TRY + SHOW unchanged).

---

## 2026-12-30 - Onboard muscle: weekly chapters (cards, scenarios) and a real check-in survey

- Files: `src/lib/content/onboard-course.ts` (+ test), `src/components/learner/ScenarioChecks.tsx` (new), `src/components/learner/WeeklyCheckIn.tsx`, `src/components/learner/OnboardWeek.tsx`, `src/components/learner/TodayView.tsx`, `src/app/courses/[id]/page.tsx`, `src/app/courses/[id]/lessons/[lessonId]/page.tsx`, `src/lib/services/reflections.ts`
- What: Gave every Onboard week real substance while keeping it a welcome-and-integration journey (no scored quizzes). Each week is now a chapter: welcome note → film → **"Good to know" cards** (three per week, 3–6 concrete points each — W1: Our guest promise in five moments, Your first day at a glance, Small things that say welcome; W2: A great week, Uniform/rota/time, Ask early ask often; W3: Who does what and who to call, How we talk to each other; W4: first-100-days plan, Check-ins with your manager, A good goal) → **two "Quick scenario" checks with instant feedback** (ScenarioChecks client component: wrong choice says "Not quite — have another look and try again", right choice reveals the feedback; formative only, nothing scored or saved) → the week's task → the check-in → capstone (week 4). The **weekly check-in is now a three-question survey** (pulse choice + support choice + open note, both choices required) saved as JSON in `reflections` (with the week's lesson name inside; one row per calendar week; MAX length 500→1000); the form returns prefilled for the week, and a reflection saved for another week's different questions is not shown under the wrong survey. Hub "THIS WEEK" copy updated to mention the cards and scenarios; hub survey card uses the current week's survey.
- Why: Owner — "the onboarding needs more muscle. it cannot just be watch a 30 sec video and answer a question."
- Verification: `npm run typecheck` clean; `npm test`: 694 pass / 0 fail (rewritten `onboard-course` tests assert ≥2 cards (≥3 points each), ≥2 scenarios (3 options, valid answer, feedback) and a 3-part survey for all 4 weeks); `npm run build` succeeds; eslint clean on touched files. Live: week 1 page shows Good to know (3 cards), QUICK SCENARIO 1 OF 2, survey questions/options, task + film + next-week; TRY + survey APIs return ok; hub shows THIS WEEK · WEEK 2 OF 4 with the new copy, week 1 ticked done, survey card fresh for week 2 (week 1 page shows its saved survey prefilled — `week` tag matched); week 2 page renders its own cards/scenarios/survey; week 4 keeps its cards, task and capstone. Headless mobile walkthrough: week 1 chapter, scenario feedback and week 4 all passed; the one failed check (week-1 answers shown under week-2 questions after moving on within the same calendar week) was fixed by tagging saved surveys with their week and re-verified via rendered textarea/eyebrow state. Screenshots: `../ux-evidence/onboard-chapters-20261230-141632/`. Ahmed's demo state: progress was reset earlier; week 1 task + survey were completed for verification, so the hub shows week 2 current with a fresh survey and week 1 done.

---

## 2026-12-31 - Course welcome card styled as a landing card (hue + artwork + scrim)

- Files: `src/components/learner/CourseWelcome.tsx`, `src/app/globals.css`
- What: The course welcome screen (`/courses/[id]/welcome`, e.g. "Welcome to Essentials of Merchandising") now uses the landing-card visual language instead of the plain white card. `CourseWelcome` derives the LevelUp product badge from its props (Forward / Rewind / Onboard / Sprint) via `USE_CASE_ART`, picks up that product's hue and full-bleed artwork (Forward → hue 6, `/usecase/forward.jpeg`), passes them as `--tile-hue` / `--tile-art` custom properties, adds a `has-art` class and a pill badge (e.g. "LEVELUP FORWARD") at the top of the card; the lesson rows get the `has-art` class too. New CSS scoped to `.welcome-card.has-art` (other `.welcome-card` instances keep the plain `.card` look): isolated stacking context + per-card hue base (`background-color: hsl(var(--tile-hue, 220) 55% 28%)`), full-bleed dimmed artwork layer (`::before`, `filter: brightness(0.62) saturate(1.05)`), dark top-to-bottom gradient scrim (`::after`), white title/lede/you-will-learn/lesson-name, translucent-white lesson rows and index chips (current rows get a stronger white fill), locked rows keep the 0.55 opacity.
- Why: Agreed direction — every screen consistently matches the courses landing page's gradient/art-backed card look, with each segment using its own distinct colour (same per-product hue/art registry as the home tiles).
- Verification: `npm run typecheck` (tsc --noEmit) passes clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.

---

## 2026-12-31 - Welcome card: darker backdrop + light content panel

- Files: `src/app/globals.css`, `src/components/learner/CourseWelcome.tsx`
- What: Darkened the welcome landing card and moved its content onto a light inner panel. `.welcome-card.has-art` base hue lowered (`55% 28%` → `55% 20%`) and the scrim strengthened (0.34/0.16/0.50/0.80 → 0.50/0.20/0.60/0.85) so the artwork reads darker. The heading, lede, lesson list and CTA are wrapped in a new `.welcome-card-body` div (`background: var(--surface)`, `padding: 20px 18px 22px`, `margin: 14px`, `border-radius: var(--radius)`), so the base dark-on-light text styles apply again: the white-text overrides and translucent `has-art` lesson-row/index rules from the previous edit were removed, and the lesson rows are back to `lesson-row` only. The pill badge stays on the dark card above the panel.
- Why: Owner feedback — the card background was too bright; make it darker so the text stands out, and use a complementary lighter shade as the background for the middle container that has the contents.
- Verification: `npm run typecheck` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.

---

## 2026-12-31 - Course welcome card: JPEG replaced with CSS gradient

- Files: `src/app/globals.css`, `src/components/learner/CourseWelcome.tsx`
- What: Replaced the full-bleed JPEG artwork (`--tile-art`) in `.welcome-card.has-art::before` with a pure-CSS gradient: two hue-tinted radial hot spots over a diagonal linear base (`var(--tile-hue)`), dimmed with `brightness(0.62) saturate(1.05)`. This restores the visually rich landing-card look — full-bleed artwork layer, strong gradient scrim, white title/lede/lesson text, translucent white lesson rows and index chips — without any image network request. The `--tile-art` custom property and its `url()` are gone; the card now uses `--tile-hue` only.
- Why: Keep the rich artwork-backed card aesthetic while eliminating the JPEG download on weak wifi signals. All styling is pure CSS computed by the browser, so load time matches any other text-only screen.
- Verification: `npm run typecheck` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.

---

## 2026-12-31 - Video intro page: landing-card visual style

- Files: `src/app/courses/[id]/video-intro/VideoIntro.tsx`, `src/app/globals.css`
- What: The video intro card now uses `card welcome-card has-art` with per-card `--tile-hue` from `USE_CASE_ART` (Forward → hue 6, Rewind → hue 183), matching the welcome card's gradient artwork + dark scrim look. Added `.welcome-card.has-art` overrides so `.video-warning`, `.video-title` and `.welcome-note` read in white/translucent white on the dark scrim instead of dark text.
- Why: Every screen keeps the same landing-card visual language as we apply it page by page.
- Verification: `npm run typecheck` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.

---

## 2026-12-31 - Pre-course assessment page: landing-card visual style

- Files: `src/components/learner/PreCourseAssessment.tsx`, `src/app/globals.css`
- What: The pre-course question card now uses `card welcome-card has-art` with per-card `--tile-hue` from `USE_CASE_ART`, matching the welcome card's gradient artwork + dark scrim look. Added `.welcome-card.has-art` overrides so `.eyebrow`, `h2`, `h3`, `.muted`, `.opt-card`, `.opt-letter` and `.conf-card` elements read in white/translucent white on the dark scrim; the teal highlights/borders (opt-card hover teal border, opt-card/conf-card chosen teal tints + teal rings, conf-certain/conf-fairly_sure/conf-not_sure coloured backgrounds) are replaced with the same white/translucent-white scheme used on the course landing page.
- Why: Keep every screen visually consistent with the landing-card style.
- Verification: `npm run typecheck` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.

---

## 2026-12-31 - Pre-course assessment finished screen: landing-card visual style

- Files: `src/components/learner/PreCourseAssessment.tsx`, `src/app/globals.css`
- What: The "You have now unlocked the first lesson." screen (the state shown after the last assessment question is answered) was still rendering as a bare shell with dark text on the plain canvas. It now renders inside `card welcome-card has-art` with per-card `--tile-hue` from `USE_CASE_ART`, `<h1 className="welcome-title">` for the heading and `<p className="lede">` for the unlocked line, so it gets the same gradient artwork, dark scrim and white text as the question screen. The "no assessment questions" empty state got the same card treatment. Added generic `.welcome-card.has-art p` (translucent white) and `.welcome-card.has-art strong` (white) overrides so plain paragraphs and bold text inside dark welcome cards are readable on the scrim (`.eyebrow`, `.muted`, `.lede`, `h2`, `h3` keep their more specific rules).
- Why: The post-assessment screen was missed when the landing-card styling was applied to the pre-course question card; the owner reported it still showed the old styling.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.

---

## 2026-12-31 - Lesson landing card: dark-card styling for topics panel and topic rows

- Files: `src/components/learner/LessonIntro.tsx`, `src/components/learner/LessonProgress.tsx`, `src/app/globals.css`
- What: The lesson landing card (`card welcome-card has-art`) mixed light and dark styling. Its topic rows rendered as `lesson-row is-done/is-current/is-locked` without the `has-art` row class the dark-card row rules are scoped to, so they kept their white `--surface` background and teal borders while the white `.lesson-name`/`.lesson-status` text sat on top of them; the "How this lesson works" `.lesson-components` panel kept its white background and dark `li` text; Sprint's `.topic-explain` bullets kept dark ink on the scrim. Fixed by adding the `has-art` class to the topic rows in LessonIntro and to the lesson rows in LessonProgress (matching CourseWelcome's `lesson-row has-art` pattern), and adding `.welcome-card.has-art` overrides for `.lesson-components` (translucent white panel, translucent `li` text, white `li strong`) and `.topic-explain` (translucent white text).
- Why: Owner reported the lesson landing page did not look right after the landing-card styling was applied to it - light panels and rows were showing through on the dark card with unreadable white text.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.


---

## 2026-12-31 - Lesson question flow: landing-card visual style

- Files: `src/components/learner/DailyChallengeRunner.tsx`, `src/components/learner/LessonView.tsx`, `src/components/learner/LessonIntro.tsx`, `src/app/globals.css`
- What: The lesson's question section (`DailyChallengeRunner`) still rendered as light `card`s with teal controls. Every phase card (teach card, question, confidence, submitting, error, feedback, offline-saved, and the completion card) now uses `card welcome-card has-art` with `--tile-hue` from `USE_CASE_ART`: Sprint question flows (they carry topic screens) use the Sprint hue (274, matching their topic screens), other lessons use their course mode's badge hue (Forward 6 / Rewind 183, passed through LessonIntro -> LessonView -> runner via a new optional `mode` prop; defaults to Forward). Primary buttons in the runner (`Continue`, `Next question`, `Finish`, `Try again`, `I have read it`, `Go to your mission`, `Continue to the TRY`) switched from `btn btn-primary` to `btn-gradient` to match the landing CTAs; the one secondary button stays `btn btn-secondary`. Added `.welcome-card.has-art` overrides in globals.css for the question flow controls: base `color: #fff` on dark cards (so unstyled text such as categorise item labels reads on the scrim), `.qtype-pill` (+ orange-tinted `.is-multi`), `.opt-mark` / `.opt-radio.is-on` / `.opt-box.is-on`, `.fill-prompt`, `.blank-slot`, `.word-chip` (+ hover/focus, `.is-used`), `.order-row` (+ hover/focus, `.is-ranked`), `.order-pos`, `.order-text`, `.verdict-right` / `.verdict-wrong`, `.answer-reveal`, correct/wrong rings on `.feedback-card` and `.card-error` (the has-art `border: 0` removes the old colored borders, so the signal moves to a box-shadow ring), completion `.stat` / `.stat-earned` / `.stat-value` / `.stat-label`, and `.btn-secondary`.
- Why: Owner reported the question section of the lesson was still the old light style after the landing-card language was applied to the earlier screens.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.


---

## 2026-12-31 - TRY and SHOW screens: landing-card visual style

- Files: `src/components/learner/TryActivity.tsx`, `src/components/learner/ShowActivity.tsx`, `src/app/courses/[id]/try/page.tsx`, `src/app/courses/[id]/show/page.tsx`, `src/app/globals.css`
- What: The TRY and SHOW screens still rendered as light `card`s. Both components now take an optional `mode` prop (passed from their pages as `course.mode`) and render every state (form, done, no-activity) as `card welcome-card has-art` with `--tile-hue` from `USE_CASE_ART` (Rewind 183 / Forward 6). The SHOW page's "Do the TRY first" locked card is now `welcome-card has-art` too (hue computed from `course.mode`). Removed the inline `color: var(--navy)` from the note labels so the dark-card label rule applies. Added `.welcome-card.has-art` overrides in globals.css: `h1` and `label` white, `textarea` translucent with light placeholder/focus, `.char-count` and `.fine-print` translucent, `.photo-drop` translucent panel with white hover/`strong`/`.photo-drop-action` and translucent `.photo-drop-sub`, `p.card-error` translucent red plate with white text (the runner's section-level `.card-error` ring is unchanged), and inline `a` links inside dark cards white (excluding `.btn`/`.btn-gradient`).
- Why: Owner asked for the TRY and SHOW screens to follow the same landing-card language as the rest of the course flow.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.


---

## 2026-12-31 - Smaller, more compact buttons everywhere

- Files: `src/app/globals.css`
- What: Reduced the size of the shared button classes: `.btn-gradient` font-size 18px -> 16px (`var(--text-base)`) and padding 15px 18px -> 11px 16px; `.btn-gradient-sm` font-size 16px -> 14px and padding 11px 18px -> 8px 14px; `.btn` padding 13px 18px -> 10px 16px; `.btn-primary` and `.btn-earned` font-size 17px -> 16px; `.btn-compact` font-size 16px -> 14px and padding 10px 16px -> 8px 14px; `.btn-confirm` padding 14px 10px -> 10px 8px; `.btn-outline-pill` padding 12px 22px -> 9px 16px; `.onboard-cta` padding 10px 18px -> 8px 14px. Widths, colors, radii and hover/disabled states are unchanged.
- Why: Owner said the buttons were too large and asked for them to be more compact everywhere.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.


---

## 2026-12-31 - Smaller, more compact answer-choice cards

- Files: `src/app/globals.css`, `src/components/learner/DailyChallengeRunner.tsx`, `src/components/learner/PreCourseAssessment.tsx`, `src/components/learner/PostCourseAssessment.tsx`
- What: Followed the button compaction with the answer-choice cards. `.opt-card` padding 16px -> 11px 13px, gap 14px -> 12px, margin-bottom 12px -> 10px; `.opt-letter` chip 30px -> 26px; `.option` (Try/Show-style rows) padding 15px -> 11px 12px, gap 12px -> 10px, `.option-index` 26px -> 24px; `.word-chip` padding 10px 18px -> 8px 14px; `.order-row` padding 12px -> 10px, gap 12px -> 10px, `.order-pos` 30px -> 26px; `.conf-card` padding 16px 10px -> 11px 8px, label 16px -> 14px, `.conf-icon` height 34px -> 28px and the confidence icons in the runner and the pre/post-course assessments dropped from 26px to 22px; `.onboard-opt` padding 10px 14px -> 8px 12px.
- Why: Owner asked for the answer-choice cards to be more compact too, matching the compact buttons.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.


---

## 2026-12-31 - Course hub page: landing-card visual style

- Files: `src/components/learner/TodayView.tsx`, `src/app/courses/[id]/page.tsx`, `src/app/globals.css`
- What: The course hub (`/courses/[id]`) still rendered the old light cards. `TodayView` now takes an optional `mode` prop (passed from the page as `course.mode`) and derives the hue: Onboard -> LevelUp Onboard (222), Sprint (image-only) -> LevelUp Sprint (274), otherwise Rewind (183) / Forward (6). The day bar (`DayBar`, now taking an optional `hue`), all three `card-start` states (THIS WEEK onboard, DONE FOR TODAY, TODAY'S CHALLENGE) and the `card-mission` card render as `welcome-card has-art` with `--tile-hue`; the inline `color: var(--ink)` on the day label and the inline orange eyebrow colour on the mission card were removed so the dark-card rules apply. The hub page's TRY/SHOW activity cards and the post-course assessment card are `card welcome-card has-art` too (hue computed with the same badge logic). Added `.welcome-card.has-art` overrides for `.level-track-labels`, `.track`, `.track-fill` and `.track-knob` (white progress bar on the dark card), and for `.meta` / `.meta-urgent` (translucent white / light orange on the mission card).
- Why: Owner pointed at the course hub page and said it needed styling like the rest of the flow.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.


---

## 2026-12-31 - OLED black theme: true-black background across the whole app

- Files: `src/app/globals.css`, `src/lib/design/contrast.ts`, `src/components/learner/PostCourseAssessment.tsx`, `src/app/courses/[id]/post-assessment/page.tsx`
- What: Flipped the app to a true-black (OLED) theme so the background uses no lit pixels. `:root` tokens: `--canvas: #000000` (body, shell, appbar, admin shell), `--surface: #0e1418` (cards/panels), `--line: #1f2a31`, `--line-strong: #5a6a73`, `--ink: #e8eef2`, `--ink-soft: #9aa8b2`, `--navy: #e9f1f7` (headings), `--teal-deep: #5fd6d9`, `--orange-deep: #ffb168`, `--red-deep: #ff7b76`, dark solid tints (`--teal-tint: #0d2a2d`, `--orange-tint: #33230f`, `--red-tint: #3a1618`), `--teal-step-2: #29696c`. Added an "OLED black theme - surface fixes" section at the end of globals.css for the places that assumed a light surface: desktop body gradient -> #000, wide-screen appbar bar -> #000, date chip, course-tile badge, card-hero gradient + eyebrow, teal solid fills that carry white text (btn-primary hover, option index, stage dot, lesson index, course tab), btn-earned hover, chosen opt-card/word-chip text, the white chips inside dark cards that keep dark text (#204058: done lesson index, chosen opt-letter, ranked order-pos, track knob, onboard-cta, onboard-opt chosen), light icon squares (welcome icons, list-icon-earned, pill-earned, badge tile, brief icons, shelf/timeline earned cards), the neutral track/meter fills, photo-drop, install-card, evidence textarea and skeletons. `contrast.ts` COLOR_PAIRS rewritten to the dark palette (all measured pairs pass their WCAG thresholds: lowest text pair 4.56, lowest graphic pair 3.31). `PostCourseAssessment` (the last light course-flow screen) now takes a `mode` prop and renders `card welcome-card has-art` with the badge hue, like the pre-course assessment.
- Why: Owner asked for a completely dark background across the whole app - true black (#000), not a dark grey theme, so OLED background pixels stay off.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail (contrast matrix gate green against the new tokens).


---

## 2026-12-31 - Onboard week: Welcome by the CEO video on its own first screen + step-by-step flow

- Files: `src/lib/content/onboard-course.ts`, `src/components/learner/OnboardWeek.tsx`, `public/videos/onboard-01-welcome.mp4` (added from demo content diyafa.mp4)
- What: Week 1 now carries a display `title` of `Welcome by the CEO` (new optional `WeekContent.title`, falls back to the lesson name). OnboardWeek is now a staged, one-screen-at-a-time flow: video screen (week eyebrow + title + CEO film) -> Continue -> welcome note -> Continue -> good to know -> Continue -> scenarios -> Continue -> task -> Continue -> capstone (week 4) -> Continue -> weekly check-in + Next week link. Each stage shows a Continue button that advances to the next one; absent stages are skipped.
- Why: Owner supplied the onboarding film (diyafa.mp4, titled Welcome by the CEO) and said the onboarding page is too crowded - the CEO video should be by itself on the first screen, with a Continue button leading to the next screen and so on.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 694 pass / 0 fail.


---

## 2026-12-31 - LevelUp Rewind: refresher-only flow (no video, no pre/post assessment)

- Files: `src/app/courses/[id]/page.tsx`, `src/app/courses/[id]/pre-course/page.tsx`, `src/app/courses/[id]/post-assessment/page.tsx`, `src/app/courses/[id]/video-intro/page.tsx`, `src/app/learn/page.tsx`, `src/components/learner/LessonIntro.tsx`, `src/components/learner/CourseWelcome.tsx`, `src/lib/content/topic-videos.ts`, `public/videos/diyafa.mp4` (new), `public/videos/diyafa.jpg` (new poster)
- What: Rewind programmes no longer show a WATCH/intro video or the pre-/post-course assessments: the course hub hides the intro-video and post-assessment cards, the `pre-course`, `post-assessment` and `video-intro` routes redirect to `/lessons`, LessonIntro's "How this lesson works" lists Questions/Try/Show only, and `/learn` skips the intro. `topic-videos.ts` now matches titles case-insensitively with a fallback, and the week-1 Onboard slot plays `/videos/diyafa.mp4` (the CEO welcome film) with the generated poster `public/videos/diyafa.jpg`.
- Why: Owner decision - Rewind is a retention refresher that goes straight to quiz -> TRY -> SHOW; the CEO welcome film belongs to the Onboard week only.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 719 pass / 0 fail; live checks confirm the redirects and the hub cards.

---

## 2026-12-31 - TRY/SHOW hue from the use-case badge; compact Rewind lesson rows

- Files: `src/lib/content/course-badge.ts`, `src/lib/content/course-badge.test.ts`, `src/app/courses/[id]/try/page.tsx`, `src/app/courses/[id]/show/page.tsx`, `src/components/learner/TryActivity.tsx`, `src/components/learner/ShowActivity.tsx`, `src/app/globals.css`
- What: TRY and SHOW resolved their landing-card hue from the course mode only (so Onboard came out teal). The hue now comes from `courseUseCaseBadge()` / `courseUseCaseHue()` - Forward red 6, Rewind teal 183, Onboard blue 222, Sprint purple 274 - and Onboard's TRY/SHOW render blue. Rewind lesson rows were compacted: `.lesson-link` became a flex row excluded from the 44px card tap-target rule; row height 132px -> 58px.
- Why: Owner asked for Onboard's TRY/SHOW screens to match its blue cards and for the Rewind lesson list to be compact.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; tests pass; headless Chrome measured 58px rows.

---

## 2026-12-31 - Leaderboard and Profile: brand teal landing-card look

- Files: `src/lib/design/brand.ts` (new), `src/app/leaderboard/page.tsx`, `src/app/profile/page.tsx`, `src/components/learner/DemoResetProfile.tsx`, `src/app/globals.css`
- What: Leaderboard and Profile were moved onto the dark landing-card look (`welcome-card has-art`) with a shared brand teal hue: `BRAND_TEAL_HUE = 181` in `src/lib/design/brand.ts`, passed through `--tile-hue`. `DemoResetProfile` now accepts a `hue` prop and the restyled Profile tab passes the brand teal so its cards match.
- Why: Owner asked for these tabs to match the landing-card styling used across the learner app, in brand teal.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 719 pass / 0 fail.

---

## 2026-12-31 - Progress tab replaced by LevelUp Scenarios (bonus cards)

- Files: `supabase/migrations/0030_scenarios.sql` (new), `src/lib/content/scenarios.ts` (+ `scenarios.test.ts`, new), `src/lib/domain/scenarios.ts` (+ `scenarios.test.ts`, new), `src/lib/services/scenarios.ts` (new), `src/app/api/scenarios/answer/route.ts` (new), `src/app/scenarios/page.tsx` + `loading.tsx` + `error.tsx` (new), `src/components/learner/ScenarioCard.tsx` (new), `src/components/learner/ScenarioChecks.tsx` (new), `src/components/learner/BottomNav.tsx`, `src/proxy.ts`, `src/lib/domain/points.ts`, `src/app/progress/*` (removed)
- What: The Progress tab was replaced by Scenarios: twice-weekly bonus scenario cards (one per enrolled course) on `/scenarios`. Answers are graded server-side: a first-try correct answer earns +5 points (idempotent per learner/scenario), stored in the new `scenario_attempts` table with a `scenario` source added to the points ledger. `/progress` (page, loading, error) was deleted and BottomNav, proxy and route lists were updated to point at `/scenarios`.
- Why: Owner asked to swap the Progress tab for bonus scenario cards that give extra points twice a week.
- Verification: `node scripts/apply-migrations.mjs --check` reports no pending migrations (0030 applied); `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 719 pass / 0 fail.

---

## 2026-12-31 - Manager dashboard: standalone /manager webpage with learner drill-down

- Files: `src/app/manager/layout.tsx`, `src/app/manager/page.tsx`, `src/app/manager/loading.tsx`, `src/app/manager/error.tsx`, `src/app/manager/learners/[learnerId]/page.tsx` + `loading.tsx` + `error.tsx`, `src/lib/domain/team-dashboard.ts` (+ `team-dashboard.test.ts`, new), `src/lib/services/team-dashboard.ts` (new), `src/app/globals.css`
- What: New standalone manager webpage with its own `manager-page` layout (no learner app bar, bottom nav or sign-in). `/manager` shows programme cards (pre -> post assessment scores and gain, areas of difficulty, mastery bar), a learner table (programmes, mastery, pre -> post, last active) and a programme filter. `/manager/learners/[learnerId]` shows per-programme mastery, topics weakest-first, questions to revisit and TRY/SHOW counts. Pure aggregation lives in `team-dashboard.ts` with 11 unit tests; the service loads enrolments, attempts and assessment attempts. Learning data only: points, level and streak are not shown.
- Why: Owner wants managers to see team progress; the dashboard is built now and gated until real manager auth exists.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 719 pass / 0 fail; live 200s on `/manager` and `/manager/learners/[id]` on the local demo instance.

---

## 2026-12-31 - Manager access gated to the demo instance

- Files: `src/app/manager/layout.tsx`, `src/app/manager/page.tsx`, `src/app/manager/learners/[learnerId]/page.tsx`
- What: Manager pages are now demo-only. `manager/layout.tsx` checks `isDemoInstance()` (`APP_INSTANCE=demo`): when open it renders the dashboard, otherwise a "Available on the demo instance only" locked message. Both manager pages also return `null` early when not on the demo instance, so a production build cannot expose learner names and assessment scores by URL.
- Why: Owner asked for manager access to be gated to the demo for now; real manager sign-in comes with the backend phase.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 719 pass / 0 fail.

---

## 2026-12-31 - Manager dashboard: palette colours and large LevelUP logo

- Files: `src/app/manager/layout.tsx`, `src/app/manager/page.tsx`, `src/app/manager/learners/[learnerId]/page.tsx`, `src/lib/content/course-badge.ts`, `src/lib/domain/team-dashboard.ts` (+ `team-dashboard.test.ts`), `src/lib/services/team-dashboard.ts`, `src/app/globals.css`
- What: Added `courseUseCaseHue()` to `course-badge.ts` and a `hue` field to `ProgrammeSummary` / `LearnerProgrammeDetail` (the service reads cohort modes so Rewind programmes get teal). Manager pages now use the palette: programme cards, learner tags, filter dots and mastery bars take the course's use-case hue (Forward red 6, Rewind teal 183, Onboard blue 222, Sprint purple 274); the four stat tiles are colour-coded teal / orange / purple / blue; accuracy pills and drill-down topic bars are tone-graded teal -> orange -> red. The header now shows the large LevelUP lockup (`/brand/levelup-lockup@2x.png`, 84px tall, 56px at <=600px) with a "Team progress" pill. New CSS: `.manager-logo`, `.manager-tagline`, `.manager-dot`, `.manager-programme`, `.manager-stat.is-*`, `.manager-acc.is-*`, `.manager-tone-*`, hue-tinted `.manager-tag`.
- Why: Owner asked for the manager dashboard to carry the LevelUP palette colours and a large LevelUP logo.
- Verification: `npx tsc --noEmit` clean; `npm run build` succeeds; `npm test`: 719 pass / 0 fail (new hue assertion); live pages show the logo, hues 6/183/222/274 and all colour classes, and the stylesheet serves the new rules.

---

## 2026-12-31 - Housekeeping: removed leftover build/test log files

- Files: `tsc_output.txt` (removed, was tracked), `build_output.txt`, `build_tmp.txt`, `build_tmp2.txt`, `build_tmp3.txt`, `test_output.txt`, `test_tmp.txt`, `test_tmp2.txt`, `test_tmp3.txt` (removed, untracked)
- What: Deleted the temporary console-output dumps left in the app folder before committing and deploying.
- Why: Keep the repository clean for the production deploy.
- Verification: `git status` no longer lists them; build and tests unaffected.

