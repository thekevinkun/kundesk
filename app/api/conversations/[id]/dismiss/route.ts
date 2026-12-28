// Dismisses a pending_handoff request — staff declines to take over
// KUN takes the chat back and tells the customer no admin can answer

import { type NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth";
import { conversations } from "@/lib/db/schema";
import { releaseConversationToAi } from "@/lib/conversations/release-to-ai";
import { ADMIN_UNAVAILABLE_REPLY } from "@/lib/constants/handoff-messages";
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

  if (conversation.handoffStatus !== "pending_handoff") {
    return NextResponse.json<ApiResponse>(
      { ok: false, error: "Conversation is not pending handoff", status: 409 },
      { status: 409 },
    );
  }

  const released = await releaseConversationToAi({
    orgId,
    conversation,
    from: "pending_handoff",
    message: ADMIN_UNAVAILABLE_REPLY,
    notification: {
      title: "Permintaan staff diabaikan",
      body: "KUN kembali menangani percakapan",
    },
    messageSend: "after",
  });

  if (!released) {
    return NextResponse.json<ApiResponse>(
      {
        ok: false,
        error: "Conversation is no longer pending handoff",
        status: 409,
      },
      { status: 409 },
    );
  }

  return NextResponse.json<ApiResponse<{ conversationId: number }>>({
    ok: true,
    data: { conversationId },
  });
}
