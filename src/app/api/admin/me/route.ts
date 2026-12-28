import { NextResponse } from "next/server";

import {
  capabilitiesOf,
  currentAdmin,
  navigationFor,
} from "../../../../lib/auth/admin.ts";

/**
 * Who am I, and what may I do.
 *
 * The admin shell calls this once and renders navigation from the answer, so
 * the interface never offers a control the permission matrix would refuse.
 */
export async function GET(): Promise<NextResponse> {
  const admin = await currentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  return NextResponse.json({
    email: admin.email,
    role: admin.role,
    grantedOrgIds: admin.grantedOrgIds,
    navigation: navigationFor(admin),
    capabilities: capabilitiesOf(admin),
  });
}