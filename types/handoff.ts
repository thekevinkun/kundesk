import type { StaffAvailabilityResult } from "@/types/staff";

// Everything needed to hand one conversation back to KUN
export interface ReleaseToAiInput {
  orgId: string;
  conversation: { id: number; sessionId: string; channelToken: string };
  // The status the chat must still have, so a concurrent change is never overwritten
  from: "human" | "pending_handoff";
  // When given, the owner must also be unchanged (null = still ownerless)
  owner?: string | null;
  // Saved and shown as a KUN bubble
  message: string;
  notification: { title: string; body: string };
  // "after" sends the bubble without holding up the rest
  messageSend: "await" | "after";
  // Tells the customer's chat why KUN is back, so it can show a notice
  reason?: "admin_unavailable";
}

// The switch is saved even when returning a chat fails, so that is reported separately
export type SetAvailabilityResult = StaffAvailabilityResult & {
  releaseIncomplete?: boolean;
};

export type ChatCountResult =
  | { ok: true; count: number }
  | { ok: false; error: string };
