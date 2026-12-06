// Sample data for the landing page's dashboard preview — invented, never real tenant data
// Numbers are modest on purpose: a screenshot should look real, not make a performance promise

import type { AvatarLook } from "@/types/live-scene";
import type {
  PreviewKnowledgeRow,
  PreviewMetric,
  PreviewQueueRow,
} from "@/types/landing-preview";

export const PREVIEW_ORG = {
  name: "Kedai Bu Sari",
  initials: "KB",
  logo: "/images/kedai-bu-sari-logo.png",
  activeCount: 4,
  pendingCount: 1,
} as const;

// Same four cards as the real overview header
export const PREVIEW_METRICS: PreviewMetric[] = [
  {
    icon: "💬",
    label: "Pesan Hari Ini",
    value: "24",
    detail: "Zona waktu bisnis",
    tone: "bg-(--color-brand-light) text-(--color-brand)",
  },
  {
    icon: "✦",
    label: "Auto-Bot",
    value: "92%",
    detail: "Jawaban KUN",
    tone: "bg-(--color-success-bg) text-(--color-success)",
  },
  {
    icon: "⚡",
    label: "Avg. Respon",
    value: "2.1s",
    detail: "Rata-rata KUN",
    tone: "bg-(--color-warning-bg) text-(--color-warning)",
  },
  {
    icon: "👥",
    label: "Pengunjung Unik",
    value: "128",
    detail: "Semua sesi",
    tone: "bg-(--color-info-bg) text-(--color-info)",
  },
];

// One pending, one manual and two KUN conversations — every state the real queue has
export const PREVIEW_QUEUE: PreviewQueueRow[] = [
  {
    sessionId: "c232573a",
    status: "pending_handoff",
    time: "5 mnt lalu",
    message: "Bisa bicara dengan admin?",
    messageCount: 1,
  },
  {
    sessionId: "cd433c2b",
    status: "human",
    time: "Baru saja",
    message: "Hai kak, aku Rayya. Ada yang bisa dibantu?",
    messageCount: 4,
  },
  {
    sessionId: "fe54bbda",
    status: "ai",
    time: "3 mnt lalu",
    message: "Apa di sini jual ikan bakar?",
    messageCount: 4,
  },
  {
    sessionId: "e9c6932e",
    status: "ai",
    time: "6 mnt lalu",
    message: "Jam buka hari ini sampai jam berapa?",
    messageCount: 2,
  },
];

export const PREVIEW_KNOWLEDGE: PreviewKnowledgeRow[] = [
  {
    typeLabel: "PDF",
    title: "menu-kedai-bu-sari.pdf",
    detail: "21 chunks · Dokumen siap · 2 jam lalu",
    isDocument: true,
  },
  {
    typeLabel: "FAQ",
    title: "Pertanyaan Umum",
    detail: "8 item · 8 chunks · 1 hari lalu",
    isDocument: false,
  },
];

// Faces use colors from the avatar palettes, picked to look different from each other
export const PREVIEW_CUSTOMER_LOOK: AvatarLook = {
  skin: "#E9B991",
  hair: "#2A1A10",
  shirt: "#D95C8A",
  hairStyle: "bun",
};
export const PREVIEW_ADMIN_LOOK: AvatarLook = {
  skin: "#6E4529",
  hair: "#1B1B1F",
  shirt: "#E5733F",
  hairStyle: "neutral",
};
