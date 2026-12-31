import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Session refresh, and a server-side guard for the learner screens.
 *
 * Next 16 renamed Middleware to Proxy. The design document (0.4, 3.3) puts
 * authorisation in the database and in server components, and that is still where
 * the real check lives. What this adds is one early redirect, because the review
 * found something the server components could not fix on their own:
 *
 *   a signed-out request for /home returned a full 200 page and then bounced to
 *   /login from the client. That is a wasted round trip, a visible flash, and a
 *   page a stranger can screenshot before it redirects.
 *
 * So an unauthenticated request for a protected path is answered with a 307 here,
 * before any of the page renders. The `next` parameter preserves where they were
 * going, so signing in returns them there.
 */

/** Learner screens that need a session. Admin routes keep their own checks. */
const PROTECTED_PREFIXES = [
  "/home",
  "/learn",
  "/missions",
  "/scenarios",
  "/profile",
  "/badges",
  "/leaderboard",
];

function isProtected(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // Nothing to refresh before the project is wired. Do not crash the app.
  if (!url || !key) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Touching getUser is what triggers the token refresh, and it is also the
  // authoritative answer to "is there a session".
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  if (!user && isProtected(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.search = "";
    redirectUrl.searchParams.set("next", pathname);

    const redirect = NextResponse.redirect(redirectUrl);

    // Carry across any refreshed cookies, so a session that was merely stale is
    // not lost by the redirect.
    for (const cookie of response.cookies.getAll()) {
      redirect.cookies.set(cookie);
    }

    return redirect;
  }

  return response;
}

export const config = {
  matcher: [
    // Skip static assets and images. Everything else may carry a session.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};