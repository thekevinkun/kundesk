export interface InvitationEmailData {
  to: string;
  orgName: string;
  inviterName: string | null;
  inviteUrl: string;
}

export type InvitationEmailParse =
  | { kind: "ignore" } // another template, or Clerk already sends it
  | { kind: "unreadable" } // ours to send, but fields are missing
  | { kind: "send"; email: InvitationEmailData };
