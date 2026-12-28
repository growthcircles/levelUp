import "server-only";

import { createClient } from "../supabase/server.ts";
import { createServiceClient } from "../supabase/service.ts";
import {
  can,
  capabilitiesFor,
  navigationCapabilities,
  type Actor,
  type Capability,
  type Decision,
  type Role,
} from "../domain/permissions.ts";

/**
 * True when the Supabase environment is present.
 *
 * A build or a request with no environment configured is not an admin session.
 * Returning null keeps a missing .env from failing the build.
 */
function hasSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
      process.env.SUPABASE_SECRET_KEY,
  );
}

export interface CurrentAdmin {
  adminId: string;
  authUserId: string;
  email: string;
  role: Role;
  grantedOrgIds: string[];
  mfaEnrolled: boolean;
}

/**
 * Resolve the signed-in admin from the session cookie.
 *
 * Admins are separate from learners: Super admin, Author and Reviewer all sign
 * in with email, password and MFA (3.1). A learner session must never resolve to
 * an admin, even if the same person holds both, so the lookup is by
 * `admins.auth_user_id` only.
 */
export async function currentAdmin(): Promise<CurrentAdmin | null> {
  // A build or a request with no environment configured is not an admin
  // session. Returning null keeps a missing .env from failing the build.
  if (!hasSupabaseEnv()) return null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const service = createServiceClient();
  const { data } = await service
    .from("admins")
    .select("id, email, role, status, auth_user_id, mfa_secret")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (!data) return null;
  if (data.status !== "active") return null;

  // An admin without MFA is not usable: 3.1 requires it, so treat the account
  // as unauthenticated rather than silently downgrading the requirement.
  if (!data.mfa_secret) return null;

  const { data: grants } = await service
    .from("author_org_grants")
    .select("org_id")
    .eq("author_id", data.id as string);

  return {
    adminId: data.id as string,
    authUserId: user.id,
    email: data.email as string,
    role: data.role as Role,
    grantedOrgIds: (grants ?? []).map((g) => g.org_id as string),
    mfaEnrolled: true,
  };
}

/** The actor shape the permission matrix works on. */
export function actorOf(admin: CurrentAdmin): Actor {
  return {
    role: admin.role,
    grantedOrgIds: admin.grantedOrgIds,
  };
}

export interface GuardResult {
  ok: boolean;
  admin: CurrentAdmin | null;
  decision: Decision;
}

/**
 * Check a capability for the signed-in admin.
 *
 * Returns the decision rather than throwing, so a route can choose its status:
 * 401 for no session, 403 for a denial.
 */
export async function guard(
  capability: Capability,
  context: { orgId?: string; isSelf?: boolean } = {},
): Promise<GuardResult> {
  const admin = await currentAdmin();
  if (!admin) return { ok: false, admin: null, decision: "denied" };
  const decision = can(actorOf(admin), capability, context);
  return { ok: decision === "allowed", admin, decision };
}

/** What the admin navigation should show for this person. */
export function navigationFor(admin: CurrentAdmin): Capability[] {
  return navigationCapabilities(actorOf(admin));
}

/** Everything this admin may do, for a permissions screen. */
export function capabilitiesOf(admin: CurrentAdmin): Capability[] {
  return capabilitiesFor(actorOf(admin));
}