import { headers } from "next/headers";
import { clerkClient } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";
import { Webhook } from "svix";
import * as Sentry from "@sentry/nextjs";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { sendWelcomeEmail } from "@/lib/email";
import { handleEmailCreated } from "@/lib/clerk/invitation-email";
import {
  orgs,
  chatbots,
  processedWebhooks,
  staffProfiles,
} from "@/lib/db/schema";
import { releaseChatsOfRemovedMember } from "@/lib/conversations/release-on-switch-off";
import { getMembershipIds } from "@/helpers/clerk-membership";

// Clerk webhook event types we care about — typed, not free text
type ClerkOrgEvent =
  | "organization.created"
  | "organization.updated"
  | "organization.deleted"
  | "organizationMembership.created"
  | "organizationMembership.deleted"
  | "email.created";

// Shape of the org data Clerk sends inside the event payload
interface ClerkOrgData {
  id: string;
  name: string;
  slug: string | null;
  created_at: number;
  updated_at: number;
  created_by: string | null;
}

// Full webhook payload shape from Clerk
// ⚠️ `data` is typed as an organization, but for organizationMembership.* events it is a
// membership (org at data.organization.id, person at data.public_user_data.user_id) —
// never read those fields directly, go through getMembershipIds()
interface ClerkWebhookPayload {
  type: ClerkOrgEvent;
  data: ClerkOrgData;
}

export async function POST(req: Request) {
  // ── 1. Read raw body and Svix headers ──
  // Svix needs the raw body string — not parsed JSON — to verify signature
  const body = await req.text();
  const headersList = await headers();

  const svixId = headersList.get("svix-id");
  const svixTimestamp = headersList.get("svix-timestamp");
  const svixSignature = headersList.get("svix-signature");

  // Reject immediately if any Svix header is missing
  if (!svixId || !svixTimestamp || !svixSignature) {
    return new Response("Missing Svix headers", { status: 400 });
  }

  // ── 2. Verify signature ──
  // Same concept as Midtrans — if the signature doesn't match, reject
  let payload: ClerkWebhookPayload;

  try {
    const wh = new Webhook(env.clerkWebhookSecret);
    payload = wh.verify(body, {
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": svixSignature,
    }) as ClerkWebhookPayload;
  } catch {
    // Signature mismatch — not from Clerk, reject
    return new Response("Invalid signature", { status: 400 });
  }

  const { type, data } = payload;

  // Emails have their own flow: send first, record after
  if (type === "email.created") return handleEmailCreated(svixId, data);

  // A removed member's chats go back to KUN BEFORE the event is claimed, so a failure is retried
  if (type === "organizationMembership.deleted") {
    const ids = getMembershipIds(data);
    if (ids) {
      try {
        const { failed } = await releaseChatsOfRemovedMember(
          ids.orgId,
          ids.userId,
        );
        if (failed > 0) {
          return new Response("Internal error", { status: 500 });
        }
      } catch (err) {
        console.error("[clerk-webhook] Failed to return chats:", err);
        Sentry.captureException(err, { tags: { area: "release-chats" } });
        return new Response("Internal error", { status: 500 });
      }
    }
  }

  // ── 3. Handle event + claim atomically in one transaction ──
  // Both the processedWebhooks insert and org mutation must succeed together
  // If org upsert fails → processedWebhooks rolls back → Clerk can retry safely
  try {
    await db.transaction(async (tx) => {
      // Claim the event inside the transaction — rolls back if org sync fails
      const inserted = await tx
        .insert(processedWebhooks)
        .values({
          externalId: svixId,
          source: "clerk",
        })
        .onConflictDoNothing()
        .returning({ id: processedWebhooks.id });

      if (inserted.length === 0) {
        // Already successfully processed — return early
        // Throwing a known string exits the transaction cleanly
        throw "already_processed";
      }

      // Handle org sync based on event type
      if (type === "organization.created" || type === "organization.updated") {
        // Upsert org — insert if new, update ONLY the name if it already exists.
        // The slug is never rewritten after creation: Settings owns it (the owner can
        // set a custom one), and Clerk's own slug would silently overwrite it on every update.
        await tx
          .insert(orgs)
          .values({
            id: data.id,
            name: data.name,
            // Append last 8 chars of orgId — guarantees uniqueness even if name is same
            slug: `${data.slug ?? data.id}-${data.id.slice(-8)}`,
            plan: "free",
            subscriptionStatus: "free",
            messagesUsed: 0,
            messagesLimit: 100,
            createdBy: data.created_by,
          })
          .onConflictDoUpdate({
            target: orgs.id,
            set: { name: data.name },
          });

        // On new org creation — seed a default chatbot row automatically.
        // onConflictDoNothing — if org.updated fires again, existing chatbot is untouched.
        // Business owner customizes name/tone/color from dashboard in Phase 5.
        if (type === "organization.created") {
          await tx
            .insert(chatbots)
            .values({
              orgId: data.id,
              // KUN owns name, tone, and greeting — no longer per-org
              systemPrompt: null,
              language: "id",
              quickReplies: JSON.stringify([
                "Jam buka hari ini sampai jam berapa?",
                "Cara ordernya bagaimana?",
                "Boleh lihat daftar harga atau paketnya?",
                "Layanan apa saja yang tersedia?",
                "Ada promo atau diskon sekarang?",
              ]),
              accentColor: "#069494",
              isActive: true,
            })
            .onConflictDoNothing();
        }
      }

      if (type === "organizationMembership.deleted") {
        // data is a membership here, not an organization — read both ids through the tested helper
        const ids = getMembershipIds(data);

        if (ids) {
          // Drop the person's staff row so a removed member can never keep an org "available".
          // Inside the transaction: if the delete fails the claim rolls back and Clerk retries.
          // Scoped by org AND user — never by user alone.
          await tx
            .delete(staffProfiles)
            .where(
              and(
                eq(staffProfiles.orgId, ids.orgId),
                eq(staffProfiles.userId, ids.userId),
              ),
            );
        } else {
          // Cannot tell whose row to delete, and a retry would carry the same payload —
          // report it and acknowledge instead of failing forever
          Sentry.captureMessage(
            "clerk webhook: unreadable membership payload",
            {
              level: "error",
              extra: { svixId },
            },
          );
        }
      }

      if (type === "organization.deleted") {
        // Soft cancel — never hard delete, preserves all tenant data
        await tx
          .update(orgs)
          .set({ subscriptionStatus: "cancelled" })
          .where(eq(orgs.id, data.id));
      }
    });

    // NOTE: ownerEmail sync is best-effort after transaction commits.
    // If Clerk API call fails, createdBy column is already persisted as fallback.
    // Backfill any affected orgs with:
    // UPDATE orgs SET owner_email = ... WHERE owner_email IS NULL AND created_by IS NOT NULL
    // A proper retry queue is planned for Phase 9 infrastructure.
    if (type === "organization.created" && data.created_by) {
      try {
        const clerk = await clerkClient();
        const user = await clerk.users.getUser(data.created_by);
        const email =
          user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)
            ?.emailAddress ?? user.emailAddresses[0]?.emailAddress;

        if (email) {
          // Update ownerEmail — if this fails, createdBy column allows manual backfill
          // via: SELECT id, created_by FROM orgs WHERE owner_email IS NULL
          await db
            .update(orgs)
            .set({ ownerEmail: email })
            .where(eq(orgs.id, data.id));

          sendWelcomeEmail(email, data.name, env.logoUrl).catch((err) =>
            console.error("[clerk-webhook] Failed to send welcome email:", err),
          );
        }
      } catch (err) {
        // Non-fatal — org created successfully, createdBy stored for backfill
        // Query to find affected orgs: SELECT id FROM orgs WHERE owner_email IS NULL AND created_by IS NOT NULL
        console.error(
          "[clerk-webhook] Failed to sync ownerEmail — backfill via createdBy column:",
          err,
        );
      }
    }

    // Transaction committed — both claim and org sync succeeded
    return new Response("OK", { status: 200 });
  } catch (err) {
    // Known early-exit: event already processed successfully before
    if (err === "already_processed") {
      return new Response("Already processed", { status: 200 });
    }

    // Unexpected error — transaction rolled back, Clerk will retry
    console.error("[clerk-webhook] Processing error:", err);
    return new Response("Internal error", { status: 500 });
  }
}
