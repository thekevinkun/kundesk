// The one way a conversation goes back from staff (or a pending request) to KUN
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { conversations, messages } from "@/lib/db/schema";
import { createNotification } from "@/lib/db/queries/dashboard";
import {
  triggerConversationMessage,
  triggerConversationReturn,
} from "@/lib/pusher";
import type { ReleaseToAiInput } from "@/types/handoff";

// Returns false when the chat no longer has the expected status — nothing is written or sent
export async function releaseConversationToAi({
  orgId,
  conversation,
  from,
  message,
  notification,
  messageSend,
}: ReleaseToAiInput): Promise<boolean> {
  // Status change and bubble are saved together or not at all
  const released = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(conversations)
      .set({ handoffStatus: "ai", takenOverAt: null, takenOverBy: null })
      .where(
        and(
          eq(conversations.id, conversation.id),
          eq(conversations.orgId, orgId), // ← tenant isolation
          eq(conversations.handoffStatus, from),
        ),
      )
      .returning({ id: conversations.id });

    if (!updated) return false;

    // Saved as assistant so it reloads as a KUN bubble
    await tx.insert(messages).values({
      orgId,
      conversationId: conversation.id,
      role: "assistant",
      content: message,
    });

    return true;
  });

  if (!released) return false;

  const send = triggerConversationMessage(orgId, conversation.channelToken, {
    conversationId: conversation.id,
    role: "assistant",
    content: message,
    handoffStatus: "ai",
  }).catch(console.error);

  if (messageSend === "after") after(send);
  else await send;

  // Dashboard badge and customer widget both switch back to KUN
  await triggerConversationReturn(
    orgId,
    { conversationId: conversation.id },
    conversation.channelToken,
  ).catch(console.error);

  await createNotification(
    orgId,
    "conversation_return",
    notification.title,
    `${conversation.sessionId.slice(0, 8)}|${notification.body}`,
    conversation.id,
  ).catch(console.error);

  return true;
}
