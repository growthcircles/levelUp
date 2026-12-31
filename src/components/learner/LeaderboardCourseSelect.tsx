"use client";

import { useRouter } from "next/navigation";

/**
 * Course selector for the weekly leaderboard.
 *
 * Only the courses the signed-in learner is enrolled on appear here (the server
 * builds the list). Picking one reloads the page with ?course=<id>, which the
 * server turns into that course's board.
 */
export function LeaderboardCourseSelect({
  courses,
  selectedProgrammeId,
}: {
  courses: Array<{ programmeId: string; programmeName: string }>;
  selectedProgrammeId: string | null;
}) {
  const router = useRouter();

  // A single course needs no picker; the board's subtitle already names it.
  if (courses.length <= 1) return null;

  return (
    <label className="lb-course-picker">
      <span className="lb-course-label">Course</span>
      <select
        className="lb-course-select"
        value={selectedProgrammeId ?? ""}
        onChange={(event) => {
          const next = event.target.value;
          router.push(`/leaderboard?course=${encodeURIComponent(next)}`);
        }}
      >
        {courses.map((course) => (
          <option key={course.programmeId} value={course.programmeId}>
            {course.programmeName}
          </option>
        ))}
      </select>
    </label>
  );
}
