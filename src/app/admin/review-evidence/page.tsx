
import { guard } from "../../../lib/auth/admin.ts";
import { orderReviewQueue } from "../../../lib/domain/missions.ts";
import { createServiceClient } from "../../../lib/supabase/service.ts";
import { ReviewActions } from "../../../components/admin/ReviewActions.tsx";

/**
 * The reviewer queue, 6.7.
 *
 * Ordering comes from the same function the API uses: earliest deadline first,
 * flagged items ahead of routine ones at the same deadline. An item past its
 * deadline auto accepts, so the queue marks it as expiring and a reviewer who
 * still wants to act can downgrade it by decision.
 */
export default async function ReviewQueuePage() {
  const access = await guard("review_evidence");
  if (!access.ok || !access.admin) {
    return (
      <main className="shell">
        <p className="eyebrow">Review</p>
        <h1>{access.admin ? "Not permitted" : "Not signed in"}</h1>
        <p className="muted">
          Reviewing evidence needs the reviewer role. An author checks content,
          not evidence.
        </p>
      </main>
    );
  }

  interface QueueRow {
    id: string;
    submitted_at: string;
    review_due_at: string;
    review_flagged: boolean;
    status: string;
    caption: string | null;
    learner: { display_name: string | null; full_name: string };
    mission: { title: string };
  }

  const service = createServiceClient();
  const { data, error } = await service
    .from("mission_submissions")
    .select(
      `id, submitted_at, review_due_at, review_flagged, status, caption,
       learner:learners!inner(display_name, full_name),
       mission:missions!inner(title)`,
    )
    .order("review_due_at", { ascending: true })
    .limit(100);

  if (error) {
    return (
      <main className="shell">
        <p className="eyebrow">Review</p>
        <h1>Could not load the queue</h1>
        <p className="muted">{error.message}</p>
      </main>
    );
  }

  const now = new Date();
  const rows = (data ?? []) as unknown as QueueRow[];
  const items = orderReviewQueue(
    rows.map((row) => {
      return {
        submissionId: row.id,
        learnerLabel: row.learner.display_name ?? row.learner.full_name,
        missionTitle: row.mission.title,
        submittedAt: new Date(row.submitted_at as string),
        reviewDueAt: new Date(row.review_due_at as string),
        flagged: Boolean(row.review_flagged),
        overdue: false,
      };
    }),
    now,
  );

  const due = items.filter((i) => !i.overdue);
  const expiring = items.filter((i) => i.overdue);

  return (
    <main className="shell">
      <p className="eyebrow">Review</p>
      <h1>Evidence queue</h1>
      <p className="muted">
        {items.length} queued. {due.length} before their deadline, {expiring.length}{" "}
        past it: these will auto accept, which is not the same as review.
      </p>

      {items.length === 0 ? (
        <section className="card">
          <h2>Nothing waiting</h2>
          <p className="muted">All submissions have been decided or not yet made.</p>
        </section>
      ) : (
        <>
          {expiring.length > 0 ? (
            <section>
              <h2>Past the deadline, will auto accept</h2>
              {expiring.map((item) => (
                <ReviewCard
                  key={item.submissionId}
                  item={item}
                  caption={
                    rows.find((r) => r.id === item.submissionId)?.caption ??
                    undefined
                  }
                  expiring
                />
              ))}
            </section>
          ) : null}

          {due.length > 0 ? (
            <section>
              <h2>Before the deadline</h2>
              {due.map((item) => (
                <ReviewCard
                  key={item.submissionId}
                  item={item}
                  caption={
                    rows.find((r) => r.id === item.submissionId)?.caption ??
                    undefined
                  }
                />
              ))}
            </section>
          ) : null}
        </>
      )}
    </main>
  );
}

function ReviewCard({
  item,
  caption,
  expiring = false,
}: {
  item: ReturnType<typeof orderReviewQueue>[number];
  caption: string | undefined;
  expiring?: boolean;
}) {
  return (
    <section className={`card ${expiring ? "card-error" : ""}`} key={item.submissionId}>
      <p className="eyebrow">{item.flagged ? "Flagged" : "Submission"}</p>
      <h2>{item.missionTitle}</h2>
      <p className="muted">
        {item.learnerLabel} · {expiring ? "past" : "by"}{" "}
        {item.reviewDueAt.toISOString().slice(0, 10)}
      </p>
      {caption ? (
        <p>
          <strong>Caption:</strong> {caption}
        </p>
      ) : null}
      <p className="muted">
        The caption is above. Decide it here, or open the full submission for
        the photo and the coach thread.
      </p>
      <ReviewActions
        submissionId={item.submissionId}
        allowDowngrade={expiring}
      />
    </section>
  );
}

export const dynamic = "force-dynamic";