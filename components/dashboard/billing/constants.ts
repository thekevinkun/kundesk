// UI-only config for plan cards — labels, icons, feature lists, colors
// Separate from types/billing.ts (which owns PlanName, PLAN_LIMITS, PLAN_PRICE)
// This is presentation data — only imported by billing UI components

import type { PlanName, SubscriptionStatus } from "@/types/billing";

export interface PlanUIConfig {
  label: string;
  desc: string;
  color: string; // icon background Tailwind class
  icon: string;
  features: string[];
  unavailable: string[];
}

export const PLAN_CONFIG: Record<PlanName, PlanUIConfig> = {
  free: {
    label: "Free",
    desc: "Coba KUN gratis untuk bisnis yang baru mulai",
    color: "bg-(--color-bg-page)",
    icon: "🌱",
    features: [
      "100 pesan / bulan",
      "3 dokumen upload",
      "50 entri Isi Manual",
      "Impor daftar harga dari teks & foto",
      "QR Code + link publik",
      "Analytics ringkas, riwayat 7 hari",
    ],
    unavailable: ["Embed widget"],
  },
  starter: {
    label: "Starter",
    desc: "KUN siap melayani pelanggan bisnis kamu 24/7",
    color: "bg-(--color-brand-light)",
    icon: "⚡",
    features: [
      "1.000 pesan / bulan",
      "20 dokumen upload",
      "300 entri Isi Manual",
      "Impor daftar harga dari teks & foto",
      "QR Code + link publik",
      "Embed widget",
      "Analytics lengkap, riwayat hingga 30 hari",
    ],
    unavailable: [],
  },
  pro: {
    label: "Pro",
    desc: "KUN untuk bisnis dengan banyak pelanggan dan katalog besar",
    color: "bg-(--color-brand-light)",
    icon: "🚀",
    features: [
      "10.000 pesan / bulan",
      "Dokumen unlimited",
      "1.000 entri Isi Manual",
      "Impor daftar harga dari teks & foto",
      "QR Code + link publik",
      "Embed widget",
      "Analytics lengkap, riwayat hingga 90 hari",
    ],
    unavailable: [],
  },
};

// Maps subscriptionStatus to display label + badge class
export function getStatusDisplay(status: SubscriptionStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "active":
      return { label: "Aktif", className: "badge-base badge-success" };
    case "past_due":
      return {
        label: "Tagihan Jatuh Tempo",
        className: "badge-base badge-warning",
      };
    case "suspended":
      return { label: "Disuspend", className: "badge-base badge-danger" };
    case "cancelled":
      return { label: "Dibatalkan", className: "badge-base badge-danger" };
    case "free":
    default:
      return {
        label: "Gratis",
        className: "badge-base badge-brand text-(--color-brand)",
      };
  }
}
