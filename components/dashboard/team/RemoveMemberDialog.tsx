"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { removeMember } from "@/lib/actions/team";
import type { TeamMember } from "@/lib/actions/team";
import { REMOVE_COPY } from "./constants";

interface RemoveMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: TeamMember | null;
  // Called after successful removal so parent can refresh list
  onRemoved: () => void;
}

const RemoveMemberDialog = ({
  open,
  onOpenChange,
  member,
  onRemoved,
}: RemoveMemberDialogProps) => {
  const [isPending, startTransition] = useTransition();

  if (!member) return null;

  const displayName =
    member.firstName || member.lastName
      ? `${member.firstName ?? ""} ${member.lastName ?? ""}`.trim()
      : member.email;

  const handleConfirm = () => {
    startTransition(async () => {
      try {
        const result = await removeMember({ userId: member.userId });
        if (result.success) {
          toast.success("Anggota dihapus", {
            description: `${displayName} telah dihapus dari tim.`,
          });
          onOpenChange(false);
          onRemoved();
          return;
        }
        toast.error("Gagal menghapus anggota", {
          description: result.error,
        });
      } catch {
        toast.error("Gagal menghapus anggota", {
          description: "Terjadi kesalahan tak terduga. Coba lagi.",
        });
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md border-red-900! dark:border-red-200! ring-2! ring-red-900/20! dark:ring-red-200/20!">
        <DialogHeader>
          <DialogTitle>{REMOVE_COPY.title}</DialogTitle>
          <DialogDescription>
            Hapus{" "}
            <span className="font-600 text-(--color-text-900)">
              {displayName}
            </span>{" "}
            dari tim? Mereka tidak akan bisa mengakses dashboard ini lagi.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
            className="border-(--color-border) text-(--color-text-700) hover:bg-(--color-brand)/75"
          >
            {REMOVE_COPY.cancelLabel}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isPending}
            className="bg-(--color-danger) text-white hover:bg-red-600"
            aria-busy={isPending}
          >
            {isPending ? "Menghapus..." : REMOVE_COPY.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default RemoveMemberDialog;
