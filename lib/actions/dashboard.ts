"use server";

// Dashboard stat server action — called by TanStack Query on the client
// Same queries as page.tsx but wrapped in a server action for client-side refetch
// requireOrg() enforces auth — never called without a valid session

import { z } from "zod/v4";
import { requireOrg, requireOrgAdmin } from "@/lib/auth";
import {
  getRecentActiveConversations,
  findConversationPage,
  getHumanUnreadConversationIds,
  getAwaitingReplyConversationIds,
  markConversationRead,
  getOrgData,
  getLiveOverviewSnapshot,
  getLiveConversationPreview,
  getPinnedConversationPreview,
  getRecentKnowledgeItems,
} from "@/lib/db/queries/dashboard";
import { getOwnerTimezone } from "@/lib/timezone";
import { getPeakHours } from "@/lib/db/queries/analytics";
import { canViewHourlyActivity } from "@/helpers/hourly-activity";
import { getDashboardCharts } from "@/lib/db/queries/dashboard";
import type {
  ActionResult,
  ConversationRow as ConversationRowType,
} from "@/types/api";
import type {
  DashboardChartData,
  LiveConversationPreview,
  RecentKnowledgeItem,
  LiveOverviewSnapshot,
} from "@/types/dashboard";

// Snapshot refetch for the dashboard overview. The active org and its timezone
// come exclusively from the server session; the browser cannot select a tenant.
export async function getLiveOverviewSnapshotAction(): Promise<LiveOverviewSnapshot> {
  const { orgId } = await requireOrg();
  const timezone = await getOwnerTimezone();
  return getLiveOverviewSnapshot(orgId, timezone);
}

export async function getLiveConversationPreviewAction(): Promise<LiveConversationPreview | null> {
  const { orgId } = await requireOrg();
  return getLiveConversationPreview(orgId);
}

export async function getRecentKnowledgeItemsAction(): Promise<
  RecentKnowledgeItem[]
> {
  const { orgId } = await requireOrg();
  return getRecentKnowledgeItems(orgId);
}

export async function getRecentActiveConversationsAction(): Promise<
  ConversationRowType[]
> {
  const { orgId } = await requireOrg();
  const rows = await getRecentActiveConversations(orgId);
  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
    lastMessageAt: row.lastMessageAt ? row.lastMessageAt.toISOString() : null,
    takenOverAt: row.takenOverAt ? row.takenOverAt.toISOString() : null,
  }));
}

// ── Find which page a conversation lives on — called by GlobalSearch before navigating ──
// Prevents ?highlight landing on page 1 when the conversation is on page 2+
export async function getConversationPageAction(
  conversationId: number,
): Promise<number> {
  // orgId from server session — never from client input
  const { orgId } = await requireOrg();
  return findConversationPage(conversationId, orgId);
}

// ── Chart data server action — called by TanStack Query when usage:updated fires ──
// Returns all three time-series datasets so charts refresh after each new message
export async function getDashboardChartData(): Promise<DashboardChartData> {
  const { orgId } = await requireOrg();
  const timezone = await getOwnerTimezone();
  return getDashboardCharts(orgId, timezone);
}

// ── Get IDs of conversations with unread messages for human agents ──
// used by dashboard and widget to trigger notifications and red badges
export async function getHumanUnreadConversationIdsAction(): Promise<number[]> {
  const { orgId } = await requireOrg();
  return getHumanUnreadConversationIds(orgId);
}

// Conversations staff opened but the customer is still waiting on — quiet "Belum dibalas" marker
export async function getAwaitingReplyConversationIdsAction(): Promise<
  number[]
> {
  const { orgId } = await requireOrg();
  return getAwaitingReplyConversationIds(orgId);
}

const markReadSchema = z.number().int().positive();

// Staff opened (or closed) a conversation — the org comes from the session, never from the browser
export async function markConversationReadAction(
  rawConversationId: unknown,
): Promise<ActionResult> {
  const parsed = markReadSchema.safeParse(rawConversationId);
  if (!parsed.success) return { success: false, error: "Invalid conversation" };
  const { orgId } = await requireOrg();
  await markConversationRead(parsed.data, orgId);
  return { success: true, data: undefined };
}

// Messages per hour of the day (business timezone), for the dashboard's "Per jam" view
// Same function and same gate as the Analytics page: admin only, on a plan that includes analytics
// The rule is enforced HERE — a hidden button in the browser is not a gate
export async function getHourlyActivityAction(): Promise<
  ActionResult<number[]>
> {
  // Throws for members, like the Analytics page refuses them
  const { orgId } = await requireOrgAdmin();

  // Plan comes from the database, never from the browser; an unreadable plan counts as Free
  const org = await getOrgData(orgId);
  if (!canViewHourlyActivity(true, org?.plan ?? "free")) {
    return {
      success: false,
      error: "Jam tersibuk tersedia di plan Starter dan Pro",
    };
  }

  const timezone = await getOwnerTimezone();
  return { success: true, data: await getPeakHours(orgId, timezone) };
}

const pinnedConversationIdSchema = z.number().int().positive();

// The conversation a staff member pinned to the live workspace
// Takes its own action instead of an argument on getLiveConversationPreviewAction, because that
// one is passed straight to useQuery, which would hand it a context object as its first argument
export async function getPinnedConversationPreviewAction(
  rawConversationId: unknown,
): Promise<LiveConversationPreview | null> {
  // A bad id is "nothing to show", not an error, and costs no authentication or database work
  const parsed = pinnedConversationIdSchema.safeParse(rawConversationId);
  if (!parsed.success) return null;
  // Organization from the session — never from the browser
  const { orgId } = await requireOrg();
  return getPinnedConversationPreview(orgId, parsed.data);
}
