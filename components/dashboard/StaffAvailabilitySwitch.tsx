"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useStaffAvailability } from "@/hooks/use-staff-availability";
import { countChatsToReleaseAction } from "@/lib/actions/staff";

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
  const [isChecking, setIsChecking] = useState(false);
  // null = no confirmation open
  const [chatCount, setChatCount] = useState<number | null>(null);

  // Switching off asks first, but only when chats would actually go back to KUN
  const handleChange = async (next: boolean) => {
    if (next) {
      setAvailable(true);
      return;
    }
    setIsChecking(true);
    try {
      const result = await countChatsToReleaseAction();
      if (!result.ok) throw new Error(result.error);
      if (result.count > 0) setChatCount(result.count);
      else setAvailable(false);
    } catch {
      toast.error("Gagal memeriksa percakapan aktif. Coba lagi.");
    } finally {
      setIsChecking(false);
    }
  };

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
      onCheckedChange={(next) => void handleChange(next)}
      disabled={isSaving || isChecking}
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

  const confirmation = (
    <Dialog
      open={chatCount !== null}
      onOpenChange={(open) => {
        if (!open) setChatCount(null);
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{chatCount} chat akan kembali ke KUN</DialogTitle>
          <DialogDescription className="text-(--color-text-500)">
            Pelanggan akan diberi tahu bahwa admin sedang tidak tersedia.
            Lanjutkan?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            onClick={() => setChatCount(null)}
            className="shrink-0 text-red-600 border border-red-200 
              hover:bg-red-600 hover:text-white hover:border-red-600 transition-all
              dark:text-red-400 dark:border-red-900 dark:hover:bg-red-600 dark:hover:text-white"
          >
            Batal
          </Button>
          <Button
            onClick={() => {
              setChatCount(null);
              setAvailable(false);
            }}
            className="btn-brand"
          >
            Ya, nonaktifkan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
              : "Kamu tidak menerima handoff. Chat manual yang kamu pegang kembali ke KUN."}
          </p>
        </div>
        {control}
        {announcement}
        {confirmation}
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
      {confirmation}
    </div>
  );
};

export default StaffAvailabilitySwitch;
