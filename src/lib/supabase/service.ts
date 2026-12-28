import "server-only";

import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client. Bypasses row level security, so it must never touch a
 * request path that runs in the browser, and never be imported from a client
 * component.
 *
 * It is required because questions are deliberately unreadable by learners
 * through RLS: a learner's only path to a question is through the server, which
 * never sends the answer (AC-12, 3.3.2).
 */
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secret) {
    throw new Error(
      "Service role environment is missing. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.",
    );
  }

  return createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}