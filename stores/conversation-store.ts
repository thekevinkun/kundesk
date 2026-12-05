// Shared state for live conversation and notification events received via Pusher
// Written by usePusherChannel, read by Topbar and NotificationPanel

import { create } from "zustand";
import type { NotificationItem } from "@/hooks/use-pusher-channel";
import type { SceneEventKind } from "@/types/live-scene";

interface ConversationStore {
  // ── Bell icon counter — notifications only (new convo, takeover, return) ──
  unreadCount: number;
  incrementUnread: () => void;
  clearUnread: () => void;

  // ── Pending handoff flag — drives red dot on chat icon ──
  // Set when any conversation enters pending_handoff, cleared when that row is clicked
  hasPendingHandoff: boolean;
  setPendingHandoff: (value: boolean) => void;

  // ── Usage — live-updated from usage:updated Pusher event ──
  messagesUsed: number | null;
  messagesLimit: number | null;
  setUsage: (used: number, limit: number) => void;

  // ── Accent color — customizable via Appearance settings ──
  accentColor: string;
  setAccentColor: (color: string) => void;

  // ── In-memory notification list — bell panel ──
  notificationItems: NotificationItem[];
  setNotifications: (items: NotificationItem[]) => void;
  prependNotification: (item: NotificationItem) => void;
  markNotificationRead: (id: number) => void;
  markAllRead: () => void;

  // ── Last verified workspace event — drives one-shot live dashboard motion ──
  // This deliberately carries only Pusher-originated state. It is not presence,
  // assignment, or simulated traffic.
  liveWorkspaceEvent: {
    id: number;
    type: SceneEventKind;
    // The conversation the event belongs to — absent for organization-wide events such as quota
    conversationId?: number | undefined;
  } | null;
  setLiveWorkspaceEvent: (
    type: SceneEventKind,
    conversationId?: number | undefined,
  ) => void;
  clearLiveWorkspaceEvent: () => void;

  // ── Conversation pinned to the live workspace from the queue ──
  // null = follow the newest conversation. Kept in memory only: a reload always starts by following.
  pinnedConversationId: number | null;
  pinConversation: (conversationId: number) => void;
  unpinConversation: () => void;
}

// Monotonic id for live workspace events — Date.now() collided when two events landed in the same millisecond
let liveWorkspaceEventSeq = 0;

export const useConversationStore = create<ConversationStore>((set) => ({
  // Bell
  unreadCount: 0,
  incrementUnread: () =>
    set((state) => ({ unreadCount: state.unreadCount + 1 })),
  clearUnread: () => set({ unreadCount: 0 }),

  // Pending handoff flag — red dot on chat icon
  hasPendingHandoff: false,
  setPendingHandoff: (value) => set({ hasPendingHandoff: value }),

  // Usage
  messagesUsed: null,
  messagesLimit: null,
  setUsage: (used, limit) => set({ messagesUsed: used, messagesLimit: limit }),

  // Accent color
  accentColor: "#069494",
  setAccentColor: (color) => set({ accentColor: color }),

  // Bell panel notifications
  notificationItems: [],
  setNotifications: (items) => set({ notificationItems: items }),
  prependNotification: (item) =>
    set((state) => ({
      notificationItems: [
        item,
        ...state.notificationItems.filter((n) => n.id !== item.id),
      ].slice(0, 20),
    })),
  markNotificationRead: (id) =>
    set((state) => ({
      notificationItems: state.notificationItems.map((n) =>
        n.id === id ? { ...n, isRead: true } : n,
      ),
    })),
  markAllRead: () =>
    set((state) => ({
      notificationItems: state.notificationItems.map((n) => ({
        ...n,
        isRead: true,
      })),
      unreadCount: 0,
    })),

  liveWorkspaceEvent: null,
  setLiveWorkspaceEvent: (type, conversationId) =>
    // Counter id — always unique and always increasing within a session
    // The conversation id is stored only when given, so org-wide events keep their old shape
    set({
      liveWorkspaceEvent:
        conversationId === undefined
          ? { id: ++liveWorkspaceEventSeq, type }
          : { id: ++liveWorkspaceEventSeq, type, conversationId },
    }),
  clearLiveWorkspaceEvent: () => set({ liveWorkspaceEvent: null }),

  // Pinned conversation — a bad id (not a positive whole number) is ignored instead of pinned
  pinnedConversationId: null,
  pinConversation: (conversationId) => {
    if (!Number.isInteger(conversationId) || conversationId < 1) return;
    set({ pinnedConversationId: conversationId });
  },
  unpinConversation: () => set({ pinnedConversationId: null }),
}));
