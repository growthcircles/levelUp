import { ScreenLoading } from "../../../../components/learner/ScreenLoading.tsx";

/** AC-106: every screen shows a loading state, never a bare panel. */
export default function Loading() {
  return <ScreenLoading label="Loading the course introduction" />;
}
