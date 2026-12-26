import * as Sentry from "@sentry/nextjs";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { sendInvitationEmail } from "@/lib/email";
import { processedWebhooks } from "@/lib/db/schema";
import { parseInvitationEmail } from "@/helpers/clerk-email";

// Never log the payload: it carries the signed accept link
export async function handleEmailCreated(
  svixId: string,
  data: unknown,
): Promise<Response> {
  const parsed = parseInvitationEmail(data);

  if (parsed.kind === "ignore") return new Response("OK", { status: 200 });

  if (parsed.kind === "unreadable") {
    // A retry would carry the same payload, so report and acknowledge
    Sentry.captureMessage("clerk webhook: unreadable invitation email", {
      level: "error",
      extra: { svixId },
    });
    return new Response("OK", { status: 200 });
  }

  const { to, orgName, inviterName, inviteUrl } = parsed.email;

  try {
    const [done] = await db
      .select({ id: processedWebhooks.id })
      .from(processedWebhooks)
      .where(eq(processedWebhooks.externalId, svixId))
      .limit(1);

    if (done) return new Response("Already processed", { status: 200 });

    await sendInvitationEmail(
      to,
      orgName,
      inviterName,
      inviteUrl,
      null, // Clerk's email event has no expiry
      env.logoUrl,
    );
  } catch (err) {
    Sentry.captureException(err, {
      tags: { area: "clerk-invitation-email" },
      extra: { svixId },
    });
    return new Response("Internal error", { status: 500 });
  }

  try {
    await db
      .insert(processedWebhooks)
      .values({ externalId: svixId, source: "clerk" })
      .onConflictDoNothing();
  } catch (err) {
    // Already sent: a 500 here would make Clerk retry and send it twice
    Sentry.captureException(err, {
      tags: { area: "clerk-invitation-email" },
      extra: { svixId },
    });
  }

  return new Response("OK", { status: 200 });
}
