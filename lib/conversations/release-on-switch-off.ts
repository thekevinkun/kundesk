// Which chats go back to KUN when a person switches off, and returning them
import * as Sentry from "@sentry/nextjs";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { conversations } from "@/lib/db/schema";
import { isAnyOtherStaffAvailable } from "@/lib/db/queries/staff";
import { releaseConversationToAi } from "@/lib/conversations/release-to-ai";
import { ADMIN_UNAVAILABLE_REPLY } from "@/lib/constants/handoff-messages";

// Own manual chats always; pending and ownerless ones only when nobody else is available
export async function findChatsToRelease(orgId: string, userId: string) {
  const othersAvailable = await isAnyOtherStaffAvailable(orgId, userId);

  const mine = and(
    eq(conversations.handoffStatus, "human"),
    eq(conversations.takenOverBy, userId),
  );
  const scope = othersAvailable
    ? mine
    : or(
        mine,
        and(
          eq(conversations.handoffStatus, "human"),
          isNull(conversations.takenOverBy),
        ),
        eq(conversations.handoffStatus, "pending_handoff"),
      );

  return db
    .select({
      id: conversations.id,
      sessionId: conversations.sessionId,
      channelToken: conversations.channelToken,
      handoffStatus: conversations.handoffStatus,
      takenOverBy: conversations.takenOverBy,
    })
    .from(conversations)
    .where(
      and(
        eq(conversations.orgId, orgId),
        scope,
        // Expired chats are left alone: only ones with a message in the last 24 hours
        sql`exists (select 1 from messages m where m.conversation_id = conversations.id 
          and m.org_id = ${orgId} and m.created_at > now() - interval '24 hours')`,
      ),
    );
}

// One failing chat never stops the others
export async function releaseChatsOnSwitchOff(
  orgId: string,
  userId: string,
): Promise<{ failed: number }> {
  const chats = await findChatsToRelease(orgId, userId);
  let failed = 0;

  for (const chat of chats) {
    const pending = chat.handoffStatus === "pending_handoff";
    try {
      await releaseConversationToAi({
        orgId,
        conversation: chat,
        from: pending ? "pending_handoff" : "human",
        ...(pending ? {} : { owner: chat.takenOverBy }),
        message: ADMIN_UNAVAILABLE_REPLY,
        notification: {
          title: "KUN kembali menangani percakapan",
          body: "Admin tidak tersedia, KUN melanjutkan percakapan",
        },
        messageSend: "after",
        reason: "admin_unavailable",
      });
    } catch (err) {
      failed += 1;
      console.error("[release] Failed to return a chat:", err);
      Sentry.captureException(err, { tags: { area: "release-on-switch-off" } });
    }
  }

  return { failed };
}
