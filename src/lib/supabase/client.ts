import { createBrowserClient } from "@supabase/ssr";

/**
 * Browser client. Uses the publishable key only, so it is safe to ship.
 * Never import the secret key anywhere under this module graph.
 */
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase environment is missing. Copy .env.local.example to .env.local.",
    );
  }

  return createBrowserClient(url, key);
}