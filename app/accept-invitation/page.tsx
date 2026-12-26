import { AcceptInvitation } from "@/components/invitation";
import { readOrgId } from "@/helpers/invitation";

export default async function AcceptInvitationPage({
  searchParams,
}: {
  searchParams: Promise<{
    org?: string | string[];
    __clerk_status?: string | string[];
    __clerk_ticket?: string | string[];
  }>;
}) {
  const params = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <AcceptInvitation
        orgId={readOrgId(params.org)}
        isNewAccount={params.__clerk_status === "sign_up"}
        hasTicket={typeof params.__clerk_ticket === "string"}
      />
    </main>
  );
}
