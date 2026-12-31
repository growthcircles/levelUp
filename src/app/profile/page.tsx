import type { CSSProperties } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../lib/auth/session.ts";
import { learnerHeaderProps } from "../../lib/auth/header-props.ts";
import { loadLearnerHome } from "../../lib/services/learner-home.ts";
import { BRAND_TEAL_HUE } from "../../lib/design/brand.ts";
import { AppHeader } from "../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../components/learner/BottomNav.tsx";
import { SignOutButton } from "../../components/learner/SignOutButton.tsx";
import { DemoResetProfile } from "../../components/learner/DemoResetProfile.tsx";
import { isDemoInstance } from "../../lib/config/instance.ts";
import { ProfilePhoto } from "../../components/learner/ProfilePhoto.tsx";
import { SignOutIcon } from "../../components/ui/Icons.tsx";
import { createServiceClient } from "../../lib/supabase/service.ts";
import { EVIDENCE_BUCKET, SIGNED_URL_SECONDS } from "../../lib/evidence/policy.ts";

/**
 * Profile.
 *
 * Three facts the learner owns, one setting they cannot yet change, and the way
 * out. Deliberately small: a frontline learner should not be hunting through
 * options on a four minute app.
 */
export default async function ProfilePage() {
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const today = localDateIn(learner.timezone);
  const home = await loadLearnerHome(learner.learnerId, today);
  // Common pages carry the brand teal, not a course use-case hue.
  const hue = BRAND_TEAL_HUE;
  const artStyle = { "--tile-hue": String(hue) } as unknown as CSSProperties;

  const db = createServiceClient();
  const { data: row } = await db
    .from("learners")
    .select("full_name, display_name")
    .eq("id", learner.learnerId)
    .maybeSingle();

  const fullName = (row?.full_name as string) ?? learner.fullName;
  const displayName = (row?.display_name as string) ?? null;

  // The photo is stored privately, so the page mints a short lived signed URL
  // rather than exposing a durable link.
  const { data: photoRow } = await db
    .from("learners")
    .select("photo_path")
    .eq("id", learner.learnerId)
    .maybeSingle();

  let photoUrl: string | null = null;
  const photoPath = (photoRow as { photo_path?: string | null } | null)?.photo_path;
  if (photoPath) {
    const { data: signed } = await db.storage
      .from(EVIDENCE_BUCKET)
      .createSignedUrl(photoPath, SIGNED_URL_SECONDS);
    photoUrl = signed?.signedUrl ?? null;
  }

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, home)} />
      <main className="shell">
        <h1 style={{ fontSize: "var(--text-3xl)", margin: "4px 0 14px" }}>
          Profile
        </h1>

        {/* photo first, because it is the one thing a learner changes about
            themselves rather than reads */}
        <section className="card welcome-card has-art" style={artStyle}>
          <ProfilePhoto
            fullName={fullName}
            displayName={displayName}
            maskedMobile={learner.maskedMobile}
            photoUrl={photoUrl}
          />
        </section>

        <section className="card welcome-card has-art" style={artStyle}>
          <h2>How to use this app</h2>
          <p className="muted">
            Open the short guide again to see how the daily questions, confidence
            and missions work.
          </p>
          <Link href="/orientation?again=1" className="btn btn-secondary">
            Open the app guide
          </Link>
        </section>

        {isDemoInstance() ? <DemoResetProfile hue={hue} /> : null}

        <section className="card welcome-card has-art" style={artStyle}>
          <div className="card-head-icon">
            <h2>Sign out</h2>
            <span className="head-icon" style={{ color: "var(--red-deep)" }}>
              <SignOutIcon size={24} />
            </span>
          </div>
          <p className="muted">
            Sign out if you change phone or leave, so your answers and evidence do
            not stay on a device you no longer use.
          </p>
          <SignOutButton variant="outline" />
        </section>

      </main>
      <BottomNav current="profile" />
    </>
  );
}