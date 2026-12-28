import type { NextConfig } from "next";

/**
 * Security headers, from the Dec 2026 external review.
 *
 * The review found no CSP, no frame blocking, and a server that advertises
 * Next.js. None of these are exotic; they are the baseline for a login form.
 *
 * The CSP is deliberately conservative. Next injects inline scripts for hydration,
 * so 'unsafe-inline' is still needed for scripts unless nonces are wired through
 * middleware; a policy that silently broke the app would be worse than none. The
 * important parts are frame-ancestors, form-action, base-uri and object-src.
 */
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // Next hydration and Turbopack runtime are inline.
      "script-src 'self' 'unsafe-inline'",
      // Tailwind-free CSS is a stylesheet, but Next injects inline style tags.
      "style-src 'self' 'unsafe-inline'",
      // Supabase storage serves the evidence photos and the profile photo.
      "img-src 'self' data: blob: https://*.supabase.co",
      "font-src 'self'",
      // Supabase auth and storage calls leave the origin.
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
      // A hosted course video (Vimeo) is framed from its own origin.
      "frame-src https://player.vimeo.com",
      "form-action 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      // Nothing may frame the app: a login form inside a frame is a phishing aid.
      "frame-ancestors 'none'",
    ].join("; "),
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    // The camera is needed for mission evidence; nothing else is.
    value: "camera=(self), microphone=(), geolocation=(), payment=()",
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Do not advertise the framework. Small, but the review asked and it costs nothing.
  poweredByHeader: false,
  // The learner bundle budget is 300 KB compressed (design document 8.1.1).
  // Keep the learner route group lean; admin-only libraries must not leak into it.
  experimental: {
    optimizePackageImports: ["@supabase/supabase-js"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;