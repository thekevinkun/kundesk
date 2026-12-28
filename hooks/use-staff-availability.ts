"use client";

import { useOrganization } from "@clerk/nextjs";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getMyStaffAvailabilityAction,
  getOrgStaffAvailabilityAction,
  setMyStaffAvailabilityAction,
} from "@/lib/actions/staff";

// Query keys for staff availability — org-scoped like every client key (rule 132)
export const staffAvailabilityKeys = {
  // The signed-in person's own switch
  me: (orgId: string) => ["staff", orgId, "me"] as const,
  // Whether anyone on the team is available — the org-wide answer the live scene will use
  org: (orgId: string) => ["staff", orgId, "org-availability"] as const,
};

// What onMutate remembers, so a failed save can put the switch back
interface MutationContext {
  previous: boolean | undefined;
}

export function useStaffAvailability() {
  const { organization } = useOrganization();
  // null until Clerk has loaded the organization — nothing is fetched before that
  const orgId = organization?.id ?? null;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: staffAvailabilityKeys.me(orgId ?? "pending"),
    queryFn: async (): Promise<boolean> => {
      const result = await getMyStaffAvailabilityAction();
      // Throw so TanStack treats a failed read as an error instead of as data
      if (!result.ok) throw new Error(result.error);
      return result.isAvailable;
    },
    enabled: orgId !== null,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const mutation = useMutation<boolean, Error, boolean, MutationContext>({
    mutationFn: async (next) => {
      const result = await setMyStaffAvailabilityAction(next);
      if (!result.ok) throw new Error(result.error);
      if (result.releaseIncomplete) {
        toast.error("Sebagian chat belum kembali ke KUN", {
          description: "Aktifkan lalu nonaktifkan lagi untuk mencoba ulang.",
        });
      }
      return result.isAvailable;
    },
    // Optimistic: the switch flips at once and is put back if the save fails
    onMutate: async (next) => {
      if (orgId === null) return { previous: undefined };
      const key = staffAvailabilityKeys.me(orgId);
      // A slow read must not land on top of the new value
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<boolean>(key);
      queryClient.setQueryData<boolean>(key, next);
      return { previous };
    },
    onError: (error, _next, context) => {
      if (orgId !== null && context?.previous !== undefined) {
        queryClient.setQueryData<boolean>(
          staffAvailabilityKeys.me(orgId),
          context.previous,
        );
      }
      toast.error("Gagal mengubah ketersediaan", {
        description: error.message,
      });
    },
    // After success OR failure: re-read the truth and refresh the org-wide answer
    onSettled: () => {
      if (orgId === null) return;
      void queryClient.invalidateQueries({
        queryKey: staffAvailabilityKeys.me(orgId),
      });
      void queryClient.invalidateQueries({
        queryKey: staffAvailabilityKeys.org(orgId),
      });
    },
  });

  return {
    // undefined until the first read has finished
    isAvailable: query.data,
    isError: query.isError,
    isSaving: mutation.isPending,
    setAvailable: (next: boolean) => mutation.mutate(next),
    retry: () => void query.refetch(),
  };
}

// Can a handoff reach anyone on the team right now?
// undefined while loading or when the read failed — callers treat unknown as available,
// so the scene never shows "away" by guess
export function useOrgStaffAvailability(): boolean | undefined {
  const { organization } = useOrganization();
  const orgId = organization?.id ?? null;

  const query = useQuery({
    queryKey: staffAvailabilityKeys.org(orgId ?? "pending"),
    queryFn: async (): Promise<boolean> => {
      const result = await getOrgStaffAvailabilityAction();
      if (!result.ok) throw new Error(result.error);
      return result.isAvailable;
    },
    enabled: orgId !== null,
    // Other people flip their own switch at any time — poll as a safety net (paused while the tab is hidden)
    staleTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
  });

  return query.data;
}
