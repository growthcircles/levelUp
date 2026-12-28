import "server-only";

/**
 * Email delivery, 6.11 and 8.9.
 *
 * The digest and the claim cards are the only outbound mail. Nothing here
 * blocks a product function: if delivery is not configured, the message is
 * logged and recorded as unsent rather than silently dropped, because a client
 * who was promised a digest and receives nothing is worse than a logged
 * failure.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type SendResult =
  | { sent: true; id: string }
  | { sent: false; reason: string };

/**
 * Send one email.
 *
 * Uses Resend when `RESEND_API_KEY` is present. Without it the message is
 * written to the log and reported as unsent, so a development run or a
 * deployment without mail can still exercise the whole path.
 */
export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.DIGEST_FROM_EMAIL;

  if (!apiKey || !from) {
    console.info(
      `[email] not configured, would have sent to ${message.to}: ${message.subject}`,
    );
    return {
      sent: false,
      reason:
        "Email is not configured. Set RESEND_API_KEY and DIGEST_FROM_EMAIL to enable delivery.",
    };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      // Never include the API key or the full body in a log line.
      console.error(`[email] delivery failed ${response.status}: ${detail.slice(0, 200)}`);
      return { sent: false, reason: `The mail service returned ${response.status}.` };
    }

    const data = (await response.json()) as { id?: string };
    return { sent: true, id: data.id ?? "unknown" };
  } catch (error) {
    console.error("[email] delivery threw", error instanceof Error ? error.message : "unknown");
    return { sent: false, reason: "The mail service could not be reached." };
  }
}