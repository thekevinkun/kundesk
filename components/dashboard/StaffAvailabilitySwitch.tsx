"use client";

import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { useStaffAvailability } from "@/hooks/use-staff-availability";

interface StaffAvailabilitySwitchProps {
  // chip = compact pill under the live scene; row = roomier layout for a settings card
  variant?: "chip" | "row";
}

// Brand color when on — the shared Switch colors itself with a token this project does not define
const SWITCH_CLASS =
  "data-[state=checked]:bg-(--color-brand) data-[state=unchecked]:bg-(--color-border)";

// The signed-in person's OWN "ready for handoff" switch — never anyone else's
const StaffAvailabilitySwitch = ({
  variant = "chip",
}: StaffAvailabilitySwitchProps) => {
  const switchId = useId();
  const { isAvailable, isError, isSaving, setAvailable, retry } =
    useStaffAvailability();

  // First read not finished: a placeholder with the final height, or a retry if it failed
  if (isAvailable === undefined) {
    return isError ? (
      <button
        type="button"
        onClick={retry}
        className="rounded-full border border-(--color-border) bg-(--color-bg-card) px-3 py-1.5 text-[10.5px] font-semibold text-(--color-text-500) hover:text-(--color-text-900) focus:outline-none focus:ring-2 focus:ring-(--color-brand)"
      >
        Ketersediaan tidak termuat · Coba lagi
      </button>
    ) : (
      <div className="skeleton h-7 w-44 rounded-full" aria-hidden="true" />
    );
  }

  const label = isAvailable
    ? "Saya siap menerima handoff"
    : "Saya tidak tersedia";

  const control = (
    <Switch
      id={switchId}
      checked={isAvailable}
      onCheckedChange={setAvailable}
      disabled={isSaving}
      aria-label="Siap menerima handoff pelanggan"
      className={SWITCH_CLASS}
    />
  );

  // Announced politely when the state changes
  const announcement = (
    <span role="status" className="sr-only">
      {label}
    </span>
  );

  if (variant === "row") {
    return (
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <label
            htmlFor={switchId}
            className="text-[13px] font-semibold text-(--color-text-900)"
          >
            {label}
          </label>
          <p className="mt-0.5 text-[12px] text-(--color-text-500)">
            {isAvailable
              ? "Pelanggan yang meminta admin akan diteruskan ke tim."
              : "Kamu tidak menerima handoff. Jika semua anggota tim nonaktif, KUN memberi tahu pelanggan bahwa admin sedang tidak tersedia."}
          </p>
        </div>
        {control}
        {announcement}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-(--color-border) bg-(--color-bg-card)/90 px-3 py-1.5 text-[10.5px] font-semibold text-(--color-text-700) shadow-sm backdrop-blur">
      <span
        className={`size-1.5 shrink-0 rounded-full ${isAvailable ? "bg-(--color-success)" : "bg-(--color-text-400)"}`}
        aria-hidden="true"
      />
      <label htmlFor={switchId} className="cursor-pointer">
        {label}
      </label>
      {control}
      {announcement}
    </div>
  );
};

export default StaffAvailabilitySwitch;
