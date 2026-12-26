"use client";

import { useEffect, useRef, useState } from "react";
import { SignIn, SignUp, useClerk, useUser } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { checkMembershipAction } from "@/lib/actions/invitation";
import { getInvitationPath } from "@/helpers/invitation";

interface AcceptInvitationProps {
  orgId: string | null;
  isNewAccount: boolean;
  hasTicket: boolean;
}

export function AcceptInvitation({
  orgId,
  isNewAccount,
  hasTicket,
}: AcceptInvitationProps) {
  const { isLoaded, user } = useUser();
  const { setActive, signOut } = useClerk();
  const [problem, setProblem] = useState<"wrong-account" | "failed" | null>(
    null,
  );
  // Join once: reloading the user re-runs the effect
  const started = useRef(false);

  // Was someone signed in before this page did anything?
  const arrivedSignedIn = useRef<boolean | null>(null);

  useEffect(() => {
    if (isLoaded && arrivedSignedIn.current === null) {
      arrivedSignedIn.current = Boolean(user);
    }
    if (!isLoaded || !user || !orgId || started.current) return;
    started.current = true;
    const currentUser = user;

    async function join(targetOrgId: string) {
      try {
        let joined = false;

        // Clerk can take a moment to record a brand-new membership
        for (let attempt = 0; attempt < 5 && !joined; attempt += 1) {
          if (attempt > 0) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }

          // An unused ticket may belong to someone else, so membership alone isn't enough
          const ticketUnused = arrivedSignedIn.current === true && hasTicket;
          joined = !ticketUnused && (await checkMembershipAction(targetOrgId));
          if (joined) break;

          const { data } = await currentUser.getOrganizationInvitations({
            status: "pending",
            pageSize: 100,
          });
          const invitation = data.find(
            (item) => item.publicOrganizationData.id === targetOrgId,
          );

          if (invitation) {
            await invitation.accept();
            joined = true;
          }
        }

        if (!joined) {
          setProblem("wrong-account");
          return;
        }

        // Refresh the browser's copy before switching organization
        await currentUser.reload();
        await setActive({ organization: targetOrgId });
        window.location.assign("/dashboard");
      } catch (err) {
        console.error("[accept-invitation] Failed to join:", err);
        setProblem("failed");
      }
    }

    void join(orgId);
  }, [isLoaded, user, orgId, setActive, hasTicket]);

  if (!isLoaded) return <p>Memuat undangan…</p>;

  if (!user) {
    const returnUrl = orgId ? getInvitationPath(orgId) : "/dashboard";
    return isNewAccount ? (
      <SignUp
        routing="hash"
        forceRedirectUrl={returnUrl}
        signInForceRedirectUrl={returnUrl}
      />
    ) : (
      <SignIn
        routing="hash"
        forceRedirectUrl={returnUrl}
        signUpForceRedirectUrl={returnUrl}
      />
    );
  }

  if (!orgId) {
    return (
      <a href="/dashboard" className="text-(--color-brand)">
        Buka dashboard
      </a>
    );
  }

  if (!problem) return <p aria-live="polite">Menggabungkan kamu ke tim…</p>;

  return (
    <section className="card-base max-w-md p-6 text-center">
      <p className="mb-4 text-(--color-text-700)">
        {problem === "wrong-account"
          ? `Kamu masuk sebagai ${user.primaryEmailAddress?.emailAddress}. Undangan ini tidak ditemukan untuk akun tersebut. Keluar, lalu lanjutkan dengan email yang diundang.`
          : "Gagal bergabung. Muat ulang halaman ini untuk mencoba lagi."}
      </p>
      
      <a href="/dashboard" className="mt-3 block text-(--color-brand) hover:underline">
        Buka dashboard
      </a>

      {problem === "wrong-account" && (
        <Button
          className="mt-3 bg-(--color-brand) hover:bg-(--color-brand-dark) text-white"
          // Back to this same URL, so the ticket is kept
          onClick={() => signOut({ redirectUrl: window.location.href })}
        >
          Keluar dan lanjutkan
        </Button>
      )}
    </section>
  );
}
