import { ScreenLoading } from "../components/learner/ScreenLoading.tsx";

/** AC-106: the root loading state, so no route can show a bare panel. */
export default function Loading() {
  return <ScreenLoading label="Loading" />;
}