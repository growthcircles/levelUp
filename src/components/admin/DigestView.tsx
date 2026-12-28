import type { Digest, DigestFigure } from "../../lib/domain/digest.ts";

/**
 * Render one digest screen. Same data as the email, so what the operator sees
 * is what the client receives.
 */

export function DigestTable({ figure }: { figure: DigestFigure }) {
  return (
    <div className="card">
      <p className="eyebrow">{figure.label}</p>
      <h2>{figure.display ?? "Not available"}</h2>
      <p className="muted">
        {figure.sample}
        {figure.note ? ` · ${figure.note}` : ""}
      </p>
    </div>
  );
}

export function DigestView({ digest }: { digest: Digest }) {
  return (
    <div>
      <section className="card">
        <p className="eyebrow">Headline</p>
        <DigestTable figure={digest.headline} />
        <p className="muted">
          All-attempt and confident accuracy sit beside it with the difference
          labelled, so the reader does not pick the biggest number (AC-82).
        </p>
        {digest.supporting.map((f) => (
          <DigestTable key={f.label} figure={f} />
        ))}
      </section>

      <section className="card">
        <p className="eyebrow">Participation</p>
        {digest.participation.map((f) => (
          <DigestTable key={f.label} figure={f} />
        ))}
      </section>

      <section className="card">
        <p className="eyebrow">Evidence</p>
        {digest.evidence.map((f) => (
          <DigestTable key={f.label} figure={f} />
        ))}
      </section>

      <section className="card">
        <p className="eyebrow">Top gaps</p>
        {digest.gaps.length === 0 ? (
          <p className="muted">No topic gaps to report this period.</p>
        ) : (
          <ul className="list">
            {digest.gaps.map((g) => (
              <li key={g.topicName}>
                <span className="muted">
                  {g.topicName}: {(g.accuracy * 100).toFixed(0)}% (n = {g.n})
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <p className="eyebrow">What this does not tell you</p>
        <ul className="list">
          {digest.limitations.map((l) => (
            <li key={l}>
              <span className="muted">{l}</span>
            </li>
          ))}
        </ul>
        <p className="muted">
          This digest carries no individual learner names.
        </p>
      </section>
    </div>
  );
}

/** Preview route data: a digest built from a cohort, or a reason it cannot be. */
export type DigestPreview =
  | { kind: "digest"; digest: Digest }
  | { kind: "none"; reason: string };