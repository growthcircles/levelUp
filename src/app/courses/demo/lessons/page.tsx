import { redirect } from "next/navigation";

import { currentLearner } from "../../../../lib/auth/session.ts";
import { listLearnerCourses } from "../../../../lib/services/learner-courses.ts";
import { selectDemoCourses } from "../../../../lib/content/demo-course.ts";
import { localDateIn } from "../../../../lib/domain/orgtime.ts";
import { isDemoInstance } from "../../../../lib/config/instance.ts";

export default async function DemoLessonsPage() {
  if (!isDemoInstance()) redirect("/home");

  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const today = localDateIn(learner.timezone);
  const courses = await listLearnerCourses(learner.learnerId, today);
  const builtCourse = courses ? selectDemoCourses(courses.courses)[0] : undefined;

  if (!builtCourse) redirect("/home");

  // Redirect to the real lessons page for the demo course.
  // This gives a stable direct link: /courses/demo/lessons → /courses/<id>/lessons
  const courseId = builtCourse.programmeId;
  redirect(`/courses/${courseId}/lessons`);
}