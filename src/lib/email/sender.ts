import "server-only";

/**
 * Outbound email.
 *
 * Only two messages exist: a password reset and the weekly digest. Both are
 * transactional and neither is marketing, so a plain Resend call is enough and a
 * templating service would be one more thing to break.
 *
 * When the key is absent the sender returns a clear failure rather than throwing,
 * so a missing configuration degrades one feature instead of taking down a route.
 */

interface SendResult {
  ok: boolean;
  /** Why it failed, safe to log. Never contains the key. */
  reason?: "not_configured" | "rejected" | "error";
}

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.DIGEST_FROM_EMAIL);
}

export async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.DIGEST_FROM_EMAIL;

  if (!key || !from) return { ok: false, reason: "not_configured" };

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: input.to,
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
      }),
    });

    if (!res.ok) {
      // The body can name the reason, for example a domain that is not verified.
      const detail = await res.text().catch(() => "");
      console.error("email rejected", res.status, detail.slice(0, 300));
      return { ok: false, reason: "rejected" };
    }

    return { ok: true };
  } catch (error) {
    console.error("email send failed", error);
    return { ok: false, reason: "error" };
  }
}

/**
 * The password reset message.
 *
 * Plain language, no marketing, and the link is the whole message. A person gets
 * one job: open the link and choose a password. The expiry is stated because a
 * link that silently stops working is worse than one that says when it dies.
 */
export function passwordResetEmail(input: {
  name: string;
  link: string;
  minutesValid: number;
}): { subject: string; text: string; html: string } {
  const subject = "Reset your LevelUp password";
  const text = [
    `Hello ${input.name},`,
    "",
    "Someone asked to reset the password for your LevelUp account.",
    "",
    "Open this link to choose a new password:",
    input.link,
    "",
    `The link works once and expires in ${input.minutesValid} minutes.`,
    "",
    "If this was not you, you can ignore this message. Your current password still works.",
    "",
    "LevelUp by Gameplan",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:24px;background:#f4f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#2e3a42">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px">
    <tr><td>
      <p style="margin:0 0 18px;font-size:20px;font-weight:700;color:#204058">Reset your password</p>
      <p style="margin:0 0 14px;font-size:16px;line-height:1.5">Hello ${escapeHtml(input.name)},</p>
      <p style="margin:0 0 18px;font-size:16px;line-height:1.5">Someone asked to reset the password for your LevelUp account.</p>
      <p style="margin:0 0 18px">
        <a href="${escapeHtml(input.link)}" style="display:inline-block;background:#0e8386;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:12px">Choose a new password</a>
      </p>
      <p style="margin:0 0 14px;font-size:14px;color:#566470">The link works once and expires in ${input.minutesValid} minutes.</p>
      <p style="margin:0 0 0;font-size:14px;color:#566470">If this was not you, ignore this message. Your current password still works.</p>
    </td></tr>
  </table>
</body></html>`;

  return { subject, text, html };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}