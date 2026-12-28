// Server-side Pusher client — fires events to connected dashboard browsers
// Mock mode: logs to console. Real mode: triggers via Pusher API.
// Channel naming convention: private-org-{orgId} — never deviate from this

import { env } from "@/lib/env";
import { MessageRole, HandoffStatus } from "@/types/chat";

// ── Event payload types ──

// Fired when a document's status changes (processing → ready | failed)
export interface DocumentUpdatedPayload {
  documentId: number;
  status: "processing" | "ready" | "failed";
  chunkCount: number; // 0 until ready
}

// ── Channel naming ──

// All private-org-{orgId} events go on this channel — consistent across the entire codebase
export function orgChannel(orgId: string): string {
  return `private-org-${orgId}`;
}

// ── Trigger function ──

// Fires an event on the private-org-{orgId}'s Pusher channel
// Callers don't check the mode — this function handles the switch
export async function triggerOrgEvent(
  orgId: string,
  event: string,
  payload: unknown,
): Promise<void> {
  const channel = orgChannel(orgId);

  // Mock mode — log the event so it's visible during development
  if (env.realtimeMode === "mock") {
    console.log(`[Pusher Mock] channel=${channel} event=${event}`, payload);
    return;
  }

  // Real mode — requires all Pusher credentials
  if (!env.pusherAppId || !env.pusherKey || !env.pusherSecret) {
    throw new Error(
      "Pusher credentials required when KUNDESK_REALTIME_MODE=pusher",
    );
  }

  // Dynamic import — Pusher server SDK only loaded in real mode
  const Pusher = (await import("pusher")).default;

  const pusher = new Pusher({
    appId: env.pusherAppId,
    key: env.pusherKey,
    secret: env.pusherSecret,
    cluster: env.pusherCluster,
    useTLS: true,
    timeout: 3000, // a silent Pusher must not hold the function open
  });

  await pusher.trigger(channel, event, payload);
}

// Fires on a per-conversation public channel — customer widget subscribes here
// Using channelToken (UUID) instead of orgId prevents cross-session data leakage
// private- prefix requires the client to auth via /api/pusher/conversation-auth,
// which checks sessionId against the conversation row — a leaked channelToken
// alone is no longer enough to subscribe
export async function triggerPublicConversationEvent(
  channelToken: string,
  event: string,
  payload: unknown,
): Promise<void> {
  const channel = `private-conversation-${channelToken}`;

  if (env.realtimeMode === "mock") {
    console.log(`[Pusher Mock] channel=${channel} event=${event}`, payload);
    return;
  }

  if (!env.pusherAppId || !env.pusherKey || !env.pusherSecret) {
    throw new Error("Pusher credentials required");
  }

  const Pusher = (await import("pusher")).default;
  const pusher = new Pusher({
    appId: env.pusherAppId,
    key: env.pusherKey,
    secret: env.pusherSecret,
    cluster: env.pusherCluster,
    useTLS: true,
    timeout: 3000, // a silent Pusher must not hold the function open
  });

  await pusher.trigger(channel, event, payload);
}

// Fires when a document's processing status changes
// Called by the processing pipeline after each status transition
export async function triggerDocumentUpdated(
  orgId: string,
  payload: DocumentUpdatedPayload,
): Promise<void> {
  await triggerOrgEvent(orgId, "document:updated", payload);
}

// ── Handoff event payload types ──

// Fired when a staff member takes over a conversation from the AI
export interface ConversationTakeoverPayload {
  conversationId: number;
  takenOverBy: string; // Clerk userId of the staff member
}

// Fired when staff returns control back to the AI
export interface ConversationReturnPayload {
  conversationId: number;
  reason?: "admin_unavailable";
}

// Fired when a new message arrives in any conversation (user, assistant, or human_agent)
export interface ConversationMessagePayload {
  conversationId: number;
  role: MessageRole;
  content: string;
  // Present when message arrives in human/pending_handoff mode — drives chat icon dot
  handoffStatus?: HandoffStatus;
}

// Fires when a staff member takes over a conversation
export async function triggerConversationTakeover(
  orgId: string,
  payload: ConversationTakeoverPayload,
): Promise<void> {
  await triggerOrgEvent(orgId, "conversation:takeover", payload);
}

// Fires when AI resumes handling after human handoff
export async function triggerConversationReturn(
  orgId: string,
  payload: ConversationReturnPayload,
  channelToken?: string,
): Promise<void> {
  const publishes: Promise<void>[] = [
    triggerOrgEvent(orgId, "conversation:return", payload),
  ];

  if (channelToken) {
    publishes.push(
      triggerPublicConversationEvent(
        channelToken,
        "conversation:return",
        payload,
      ),
    );
  }

  // Run both publishes concurrently — one failure doesn't suppress the other
  const results = await Promise.allSettled(publishes);
  const firstFailure = results.find(
    (r): r is PromiseRejectedResult => r.status === "rejected",
  );
  if (firstFailure) {
    throw firstFailure.reason;
  }
}

// Fires when a new message is added:
// private-org-{orgId} → dashboard staff see it live
// conversation-{conversationId} → only the relevant customer widget receives it
export async function triggerConversationMessage(
  orgId: string,
  channelToken: string,
  payload: ConversationMessagePayload,
): Promise<void> {
  // Dashboard gets it on the private org channel
  await triggerOrgEvent(orgId, "conversation:message", payload);
  // Customer widget gets it on the per-conversation public channel
  await triggerPublicConversationEvent(
    channelToken,
    "conversation:message",
    payload,
  );
}

// Fires when a new notification is created — dashboard panel updates live
export async function triggerNotificationNew(
  orgId: string,
  payload: { id: number; type: string; title: string; body: string },
): Promise<void> {
  await triggerOrgEvent(orgId, "notification:new", payload);
}

// Fired after each successful AI response — live stat card updates on dashboard
export interface UsageUpdatedPayload {
  messagesUsed: number; // new count post-increment
  messagesLimit: number; // unchanged — included so BotStatusPanel can update too
}

export async function triggerUsageUpdated(
  orgId: string,
  payload: UsageUpdatedPayload,
): Promise<void> {
  await triggerOrgEvent(orgId, "usage:updated", payload);
}
