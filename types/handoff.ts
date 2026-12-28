// Everything needed to hand one conversation back to KUN
export interface ReleaseToAiInput {
  orgId: string;
  conversation: { id: number; sessionId: string; channelToken: string };
  // The status the chat must still have, so a concurrent change is never overwritten
  from: "human" | "pending_handoff";
  // Saved and shown as a KUN bubble
  message: string;
  notification: { title: string; body: string };
  // "after" sends the bubble without holding up the rest
  messageSend: "await" | "after";
}
