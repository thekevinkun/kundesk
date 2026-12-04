// Pure rules for the "Mulai dengan KUN" checklist: what counts as done, in what order, and who sees it
// Kept out of the component so every step and the admin-only rule are tested

import type {
  StartChecklistInput,
  StartChecklistState,
  StartChecklistStep,
} from "@/types/dashboard";

// The profile fields as stored — arrays are checked by length only
interface ProfileFields {
  about: string | null;
  address: string | null;
  contacts: readonly unknown[];
  hours: readonly unknown[];
  paymentMethods: readonly unknown[];
}

// True when the owner has filled in anything at all — a profile row full of defaults does not count
export function hasProfileContent(profile: ProfileFields): boolean {
  if ((profile.about ?? "").trim() !== "") return true;
  if ((profile.address ?? "").trim() !== "") return true;
  return (
    profile.contacts.length > 0 ||
    profile.hours.length > 0 ||
    profile.paymentMethods.length > 0
  );
}

export function deriveStartChecklist(
  input: StartChecklistInput,
): StartChecklistState {
  // The public chat page exists only for an active KUN with a slug (inactive chatbots answer 404)
  const canTry = input.botActive && input.slug !== "";

  const steps: StartChecklistStep[] = [
    {
      id: "profile",
      title: "Isi profil bisnis",
      detail:
        "Alamat, jam buka, kontak, dan metode pembayaran langsung masuk ke jawaban KUN.",
      href: "/dashboard/knowledge",
      opensNewTab: false,
      done: input.profileHasContent,
    },
    {
      id: "knowledge",
      title: "Ajari KUN",
      detail:
        "Unggah menu atau daftar harga, atau tulis langsung di Isi Manual.",
      href: "/dashboard/knowledge",
      opensNewTab: false,
      // Chunks include Isi Manual, so either way of teaching KUN completes this step
      done: input.totalChunks > 0,
    },
    {
      id: "try",
      title: "Coba tanya KUN",
      detail: canTry
        ? "Buka halaman chat pelangganmu dan ajukan satu pertanyaan. Percakapan percobaan ikut dihitung ke kuota."
        : "KUN sedang nonaktif. Aktifkan KUN dulu agar bisa dicoba.",
      href: canTry
        ? `/chat/${encodeURIComponent(input.slug)}`
        : "/dashboard/chatbot",
      opensNewTab: canTry,
      // A real customer conversation counts too — either way KUN has answered someone
      done: input.totalConversationCount > 0,
    },
  ];

  const doneCount = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done);

  return {
    visible: input.isAdmin && doneCount < steps.length,
    steps,
    doneCount,
    nextStepId: next?.id ?? null,
  };
}
