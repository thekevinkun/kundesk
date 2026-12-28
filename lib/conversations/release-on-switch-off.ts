// Returning a person's chats to KUN: when they switch off, or are removed from the team
import * as Sentry from "@sentry/nextjs";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { conversations } from "@/lib/db/schema";
import { isAnyOtherStaffAvailable } from "@/lib/db/queries/staff";
import { releaseConversationToAi } from "@/lib/conversations/release-to-ai";
import { ADMIN_UNAVAILABLE_REPLY } from "@/lib/constants/handoff-messages";

// Own manual chats, plus pending and ownerless ones when asked
function listChats(orgId: string, userId: string, includeUnowned: boolean) {
  const mine = and(
    eq(conversations.handoffStatus, "human"),
    eq(conversations.takenOverBy, userId),
  );
  const scope = includeUnowned
    ? or(
        mine,
        and(
          eq(conversations.handoffStatus, "human"),
          isNull(conversations.takenOverBy),
        ),
        eq(conversations.handoffStatus, "pending_handoff"),
      )
    : mine;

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
        sql`exists (select 1 from messages m where m.conversation_id = conversations.id and m.org_id = ${orgId} and m.created_at > now() - interval '24 hours')`,
      ),
    );
}

// One failing chat never stops the others
async function releaseChats(
  orgId: string,
  chats: Awaited<ReturnType<typeof listChats>>,
): Promise<{ failed: number }> {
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
      Sentry.captureException(err, { tags: { area: "release-chats" } });
    }
  }

  return { failed };
}

// The last available person also takes pending and ownerless chats with them
export async function findChatsToRelease(orgId: string, userId: string) {
  const othersAvailable = await isAnyOtherStaffAvailable(orgId, userId);
  return listChats(orgId, userId, !othersAvailable);
}

export async function releaseChatsOnSwitchOff(
  orgId: string,
  userId: string,
): Promise<{ failed: number }> {
  return releaseChats(orgId, await findChatsToRelease(orgId, userId));
}

// A removed member: only their own chats
export async function releaseChatsOfRemovedMember(
  orgId: string,
  userId: string,
): Promise<{ failed: number }> {
  return releaseChats(orgId, await listChats(orgId, userId, false));
}
