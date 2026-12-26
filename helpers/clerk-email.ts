import { z } from "zod/v4";
import type { InvitationEmailParse } from "@/types/clerk";

// Enough to decide whether this email is ours to send
const envelopeSchema = z.object({
  slug: z.string(),
  delivered_by_clerk: z.boolean(),
});

const invitationSchema = z.object({
  to_email_address: z.email(),
  data: z.object({
    action_url: z.url(),
    inviter_name: z.string().nullish(),
    org: z.object({ name: z.string().min(1) }),
  }),
});

export function parseInvitationEmail(data: unknown): InvitationEmailParse {
  const envelope = envelopeSchema.safeParse(data);

  // Only an explicit false means Clerk is NOT sending it, so anything else is left alone
  if (
    !envelope.success ||
    envelope.data.slug !== "organization_invitation" ||
    envelope.data.delivered_by_clerk
  ) {
    return { kind: "ignore" };
  }

  const invitation = invitationSchema.safeParse(data);
  if (!invitation.success) return { kind: "unreadable" };

  const { to_email_address, data: fields } = invitation.data;

  return {
    kind: "send",
    email: {
      to: to_email_address,
      orgName: fields.org.name,
      inviterName: fields.inviter_name?.trim() || null,
      inviteUrl: fields.action_url,
    },
  };
}
