// Returns a conversation from staff back to KUN
// Only valid when handoffStatus is "human"

import { type NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth";
import { conversations } from "@/lib/db/schema";
import { releaseConversationToAi } from "@/lib/conversations/release-to-ai";
import type { ApiResponse } from "@/types/api";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(
  _request: NextRequest,
  { params }: RouteParams,
): Promise<NextResponse> {
  const { orgId } = await requireOrg();

  const { id } = await params;

  if (!/^\d+$/.test(id)) {
    return NextResponse.json<ApiResponse>(
      { ok: false, error: "Invalid conversation ID", status: 400 },
      { status: 400 },
    );
  }

  const conversationId = Number(id);

  // Fetch conversation with IDOR protection
  const [conversation] = await db
    .select({
      id: conversations.id,
      handoffStatus: conversations.handoffStatus,
      sessionId: conversations.sessionId,
      channelToken: conversations.channelToken,
    })
    .from(conversations)
    .where(
      and(
        eq(conversations.id, conversationId),
        eq(conversations.orgId, orgId), // ← tenant isolation
      ),
    )
    .limit(1);

  if (!conversation) {
    return NextResponse.json<ApiResponse>(
      { ok: false, error: "Conversation not found", status: 404 },
      { status: 404 },
    );
  }

  const notHuman = () =>
    NextResponse.json<ApiResponse>(
      {
        ok: false,
        error: "Conversation is not in human handoff mode",
        status: 409,
      },
      { status: 409 },
    );

  if (conversation.handoffStatus !== "human") return notHuman();

  const released = await releaseConversationToAi({
    orgId,
    conversation,
    from: "human",
    message:
      "Halo, Kak! KUN kembali menangani percakapan ini ya. Silahkan lanjutkan pesan kakak! 😊",
    notification: {
      title: "KUN kembali menangani percakapan",
      body: "KUN melanjutkan percakapan",
    },
    messageSend: "await",
  });

  // Another request changed the status between the read and the update
  if (!released) return notHuman();

  return NextResponse.json<ApiResponse<{ conversationId: number }>>({
    ok: true,
    data: { conversationId },
  });
}
