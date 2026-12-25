// Dashboard stat queries — all scoped to orgId (tenant isolation)
// Called in parallel from dashboard page.tsx via Promise.all
// Never called without orgId — requireOrg() enforces this upstream

import { eq, ne, lt, count, countDistinct, and, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  orgs,
  messages,
  conversations,
  chatbots,
  documents,
  chunks,
  knowledgeSections,
  knowledgeEntries,
  notifications,
  businessProfiles,
} from "@/lib/db/schema";
import { getOwnerDayBounds } from "@/lib/timezone";
import { getOrgMemberFirstName } from "@/lib/clerk/org-member-name";
import { createLiveOverviewSnapshot } from "@/lib/dashboard/live-overview";
import { toDateSafe } from "@/helpers/format";
import { QUEUE_FETCH_LIMIT } from "@/helpers/conversation-queue";
import { splitAttention } from "@/helpers/conversation-attention";
import { hasProfileContent } from "@/helpers/start-checklist";
import { mondayIndex } from "@/helpers/activity-card";
import { LIVE_PREVIEW_MESSAGE_LIMIT } from "@/helpers/live-transcript";
import type { SubscriptionStatus } from "@/types/billing";
import type { HandoffStatus, DeliveryChannel } from "@/types/chat";
import type {
  ConversationAttentionCandidate,
  DashboardChartData,
  LiveOverviewSnapshot,
  LiveConversationPreview,
  RecentKnowledgeItem,
} from "@/types/dashboard";

// ── Total messages sent to this org's chatbot ──
// Counts ALL roles (user + assistant + human_agent) — full volume metric
export async function getTotalMessages(orgId: string): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(messages)
    .where(
      and(
        eq(messages.orgId, orgId),
        // Count customer messages only — "user" role represents real inbound demand
        // assistant and human_agent are responses, not customer contacts
        eq(messages.role, "user"),
      ),
    );

  return result?.total ?? 0;
}

// ── Customer messages received in the owner's local calendar day ──
// Message timestamps are stored in UTC. Convert the tenant's local day to UTC
// bounds before filtering so midnight is correct for every IANA timezone.
export async function getCustomerMessagesToday(
  orgId: string,
  timezone: string,
): Promise<number> {
  const { start, end } = getOwnerDayBounds(timezone);
  const result = await db.execute<{ total: number }>(
    sql`
      SELECT COUNT(*)::int AS total
      FROM ${messages}
      WHERE org_id = ${orgId}
        AND role = 'user'
        AND created_at >= ${start.toISOString()}::timestamp
        AND created_at < ${end.toISOString()}::timestamp
    `,
  );

  return result.rows[0]?.total ?? 0;
}

// ── Live queue summary — active means a conversation with activity in 24h ──
// The definition deliberately mirrors getRecentActiveConversations so the future
// operations board and the existing activity list cannot disagree.
export async function getActiveConversationSummary(orgId: string): Promise<{
  activeConversationCount: number;
  pendingHandoffCount: number;
}> {
  const result = await db.execute<{
    active_conversation_count: number;
    pending_handoff_count: number;
  }>(
    sql`
      SELECT
        COUNT(*)::int AS active_conversation_count,
        COUNT(*) FILTER (WHERE c.handoff_status = 'pending_handoff')::int
          AS pending_handoff_count
      FROM ${conversations} c
      WHERE c.org_id = ${orgId}
        AND EXISTS (
          SELECT 1
          FROM ${messages} m
          WHERE m.conversation_id = c.id
            AND m.org_id = ${orgId}
            AND m.created_at > NOW() - INTERVAL '24 hours'
        )
    `,
  );

  const row = result.rows[0];
  return {
    activeConversationCount: row?.active_conversation_count ?? 0,
    pendingHandoffCount: row?.pending_handoff_count ?? 0,
  };
}

// ── Total handoffs — permanent analytics truth, not the live pending queue ──
// wasHandedOff is set when a customer requests a handoff and intentionally stays
// true after staff takes over, dismisses it, or returns the conversation to KUN.
export async function getTotalHandoffCount(orgId: string): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(conversations)
    .where(
      and(eq(conversations.orgId, orgId), eq(conversations.wasHandedOff, true)),
    );

  return result?.total ?? 0;
}

// ── All conversations ever started — the base for "finished without staff" ──
// Same population getTotalHandoffCount counts, so the two numbers compare fairly
export async function getTotalConversationCount(
  orgId: string,
): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(conversations)
    .where(eq(conversations.orgId, orgId));

  return result?.total ?? 0;
}

// ── Auto-answer rate — assistant messages / total messages × 100 ──
// "Terjawab Otomatis" stat — shows how much the AI is handling
export async function getAnsweredRate(orgId: string): Promise<number> {
  // Run both counts in parallel — no need to wait for one before the other
  const [totalResult, assistantResult] = await Promise.all([
    // Base: customer messages only — same denominator as getTotalMessages
    db
      .select({ total: count() })
      .from(messages)
      .where(and(eq(messages.orgId, orgId), eq(messages.role, "user"))),
    // Numerator: AI replies only — human_agent replies don't count as "auto-answered"
    db
      .select({ total: count() })
      .from(messages)
      .where(and(eq(messages.orgId, orgId), eq(messages.role, "assistant"))),
  ]);

  const total = totalResult[0]?.total ?? 0;
  const answered = assistantResult[0]?.total ?? 0;

  // Avoid division by zero — return 0 if no messages yet
  if (total === 0) return 0;

  // e.g. 97.3 — what percentage of customer messages KUN handled automatically
  // Capped at 100 — canned assistant messages (takeover/return) can inflate the
  // numerator beyond the user-message denominator, but the rate can't exceed 100%
  return Math.min(Math.round((answered / total) * 1000) / 10, 100);
}

// ── Unique visitors — distinct sessionIds across all conversations ──
// Each browser session = one anonymous visitor (no auth required for customers)
export async function getUniqueVisitors(orgId: string): Promise<number> {
  const [result] = await db
    .select({ total: countDistinct(conversations.sessionId) })
    .from(conversations)
    .where(
      // Scope to org — tenant isolation
      eq(conversations.orgId, orgId),
    );

  return result?.total ?? 0;
}

// ── Daily message trend — last 30 days for area chart ──
// Returns array of { date: "DD/MM", count: number } sorted oldest→newest
export async function getDailyMessageTrend(
  orgId: string,
  timezone: string,
  days: number = 30,
): Promise<{ date: string; count: number }[]> {
  const result = await db.execute<{ date: string; count: number }>(
    sql`
      WITH local_msgs AS (
        SELECT
          DATE_TRUNC('day', timezone(${timezone}, created_at AT TIME ZONE 'UTC')) AS local_day
        FROM messages
        WHERE org_id = ${orgId}
          AND role = 'user'
      )
      SELECT
        TO_CHAR(local_day, 'DD/MM') AS date,
        COUNT(*)::int AS count
      FROM local_msgs
      WHERE local_day >= DATE_TRUNC('day', timezone(${timezone}, now()))
        - make_interval(days => ${days - 1}::int)
        AND local_day <= DATE_TRUNC('day', timezone(${timezone}, now()))
      GROUP BY local_day
      ORDER BY local_day ASC
      `,
  );

  return result.rows as { date: string; count: number }[];
}

// ── Monthly message totals — current year vs previous year for line chart ──
// Returns { current: number[], previous: number[] } — index 0 = January
export async function getMonthlyMessageComparison(
  orgId: string,
  timezone: string,
): Promise<{
  current: number[];
  previous: number[];
}> {
  const nowInTz = new Date(
    new Date().toLocaleString("en-US", { timeZone: timezone }),
  );
  const currentYear = nowInTz.getFullYear();
  const previousYear = currentYear - 1;

  const result = await db.execute<{
    year: number;
    month: number;
    count: number;
  }>(
    sql`
      WITH local_msgs AS (
        SELECT
          EXTRACT(YEAR FROM timezone(${timezone}, created_at AT TIME ZONE 'UTC'))::int AS year,
          EXTRACT(MONTH FROM timezone(${timezone}, created_at AT TIME ZONE 'UTC'))::int AS month
        FROM messages
        WHERE org_id = ${orgId}
          AND role = 'user'
      )
      SELECT
        year,
        month,
        COUNT(*)::int AS count
      FROM local_msgs
      WHERE year IN (${currentYear}, ${previousYear})
      GROUP BY year, month
      ORDER BY year, month
    `,
  );

  const current = Array<number>(12).fill(0);
  const previous = Array<number>(12).fill(0);

  for (const row of result.rows as {
    year: number;
    month: number;
    count: number;
  }[]) {
    const idx = row.month - 1;
    if (row.year === currentYear) current[idx] = row.count;
    else previous[idx] = row.count;
  }

  return { current, previous };
}

// ── Weekly message counts — Mon–Sun this week for bar chart ──
// Returns array of 7 numbers, index 0 = Monday
export async function getWeeklyMessages(
  orgId: string,
  timezone: string,
): Promise<number[]> {
  const result = await db.execute<{ dow: number; count: number }>(
    sql`
      WITH local_msgs AS (
        SELECT
          EXTRACT(DOW FROM timezone(${timezone}, created_at AT TIME ZONE 'UTC'))::int AS dow,
          DATE_TRUNC('week', timezone(${timezone}, created_at AT TIME ZONE 'UTC')) AS local_week
        FROM messages
        WHERE org_id = ${orgId}
          AND role = 'user'
      )
      SELECT
        dow,
        COUNT(*)::int AS count
      FROM local_msgs
      WHERE local_week = DATE_TRUNC('week', timezone(${timezone}, now()))
      GROUP BY dow
      ORDER BY dow
    `,
  );

  const week = Array<number>(7).fill(0);
  for (const row of result.rows as { dow: number; count: number }[]) {
    const idx = row.dow === 0 ? 6 : row.dow - 1;
    week[idx] = row.count;
  }

  return week;
}

// ── Chart data bundle — all three time-series queries in one call ──
// Returned together so the client can refetch all charts in a single server action call
export async function getDashboardCharts(
  orgId: string,
  timezone: string,
): Promise<DashboardChartData> {
  const [dailyTrend, monthlyComparison, weeklyMessages] = await Promise.all([
    getDailyMessageTrend(orgId, timezone),
    getMonthlyMessageComparison(orgId, timezone),
    getWeeklyMessages(orgId, timezone),
  ]);

  // Derive calendar values in the owner's timezone — never from the browser.
  const nowInTz = new Date(
    new Date().toLocaleString("en-US", { timeZone: timezone }),
  );
  const currentYear = nowInTz.getFullYear();

  return {
    dailyTrend,
    monthlyCurrent: monthlyComparison.current,
    monthlyPrevious: monthlyComparison.previous,
    weeklyMessages,
    // Same timezone-shifted clock the year and month above come from, so "today" matches the data
    todayIndex: mondayIndex(nowInTz.getDay()),
    currentYear,
    currentMonth: nowInTz.getMonth(),
  };
}

// ── Recent conversations — last 10 for dashboard overview table ──
// Joins messages to get the last message preview per conversation
// Scoped to orgId — tenant isolation
export async function getRecentConversations(orgId: string): Promise<
  {
    id: number;
    sessionId: string;
    handoffStatus: HandoffStatus;
    deliveryChannel: DeliveryChannel;
    createdAt: Date;
    lastMessage: string | null;
    lastMessageAt: Date | null;
    messageCount: number;
    takenOverBy: string | null;
    takenOverAt: Date | null;
  }[]
> {
  // Raw SQL — Drizzle doesn't have a clean DISTINCT ON abstraction
  // Gets last message per conversation + total message count in one query
  const result = await db.execute<{
    id: number;
    session_id: string;
    handoff_status: HandoffStatus;
    delivery_channel: DeliveryChannel;
    created_at: Date;
    last_message: string | null;
    last_message_at: Date | null;
    message_count: number;
    taken_over_by: string | null;
    taken_over_at: Date | null;
  }>(
    sql`
      SELECT
        c.id,
        c.session_id,
        c.handoff_status,
        c.delivery_channel,
        c.created_at,
        c.taken_over_by,
        c.taken_over_at,

        -- Last message timestamp — used to derive expired status client-side
        (
          SELECT m.created_at
          FROM ${messages} m
          WHERE m.conversation_id = c.id
          ORDER BY m.created_at DESC
          LIMIT 1
        ) AS last_message_at,

        -- Last message content — truncated to 80 chars for preview
        LEFT(
          (
            SELECT m.content
            FROM ${messages} m
            WHERE m.conversation_id = c.id
            ORDER BY m.created_at DESC
            LIMIT 1
          ),
          80
        ) AS last_message,

        -- Total message count for this conversation
        (
          SELECT COUNT(*)::int
          FROM ${messages} m
          WHERE m.conversation_id = c.id
        ) AS message_count

      FROM ${conversations} c
      WHERE c.org_id = ${orgId}
      ORDER BY c.created_at DESC
    `,
  );

  return result.rows.map((row) => ({
    id: row.id,
    sessionId: row.session_id,
    handoffStatus: row.handoff_status,
    deliveryChannel: row.delivery_channel,
    createdAt: toDateSafe(row.created_at),
    lastMessage: row.last_message,
    lastMessageAt: row.last_message_at ? toDateSafe(row.last_message_at) : null,
    messageCount: row.message_count,
    takenOverBy: row.taken_over_by,
    takenOverAt: row.taken_over_at ? toDateSafe(row.taken_over_at) : null,
  }));
}

// ── Recent ACTIVE conversations — excludes expired (no activity in last 24h) ──
// Used by RecentConversationsPanel — expired conversations are irrelevant there
export async function getRecentActiveConversations(orgId: string): Promise<
  {
    id: number;
    sessionId: string;
    handoffStatus: HandoffStatus;
    deliveryChannel: DeliveryChannel;
    createdAt: Date;
    lastMessage: string | null;
    lastMessageAt: Date | null;
    messageCount: number;
    takenOverBy: string | null;
    takenOverAt: Date | null;
  }[]
> {
  const result = await db.execute<{
    id: number;
    session_id: string;
    handoff_status: HandoffStatus;
    delivery_channel: DeliveryChannel;
    created_at: Date;
    last_message: string | null;
    last_message_at: Date | null;
    message_count: number;
    taken_over_by: string | null;
    taken_over_at: Date | null;
  }>(
    sql`
      SELECT
        c.id,
        c.session_id,
        c.handoff_status,
        c.delivery_channel,
        c.created_at,
        c.taken_over_by,
        c.taken_over_at,

        -- Last message timestamp — used for sorting and activity check
        (
          SELECT m.created_at
          FROM ${messages} m
          WHERE m.conversation_id = c.id
          ORDER BY m.created_at DESC
          LIMIT 1
        ) AS last_message_at,

        -- Last message preview
        LEFT((
          SELECT m.content
          FROM ${messages} m
          WHERE m.conversation_id = c.id
          ORDER BY m.created_at DESC
          LIMIT 1
        ), 80) AS last_message,

        -- Active message count — only conversations reaching this point are active
        (
          SELECT COUNT(*)::int
          FROM ${messages} m
          WHERE m.conversation_id = c.id
        ) AS message_count

      FROM ${conversations} c
      WHERE c.org_id = ${orgId}
        -- Only include conversations with activity in the last 24 hours
        -- Expired conversations are irrelevant for the overview panel
        AND EXISTS (
          SELECT 1
          FROM ${messages} m
          WHERE m.conversation_id = c.id
            AND m.created_at > NOW() - INTERVAL '24 hours'
        )
      ORDER BY
        -- pending_handoff first — needs immediate staff attention
        CASE WHEN c.handoff_status = 'pending_handoff' THEN 0 ELSE 1 END,
        -- then by most recent activity
        (
          SELECT m.created_at
          FROM ${messages} m
          WHERE m.conversation_id = c.id
          ORDER BY m.created_at DESC
          LIMIT 1
        ) DESC
      LIMIT ${QUEUE_FETCH_LIMIT}
    `,
  );

  return result.rows.map((row) => ({
    id: row.id,
    sessionId: row.session_id,
    handoffStatus: row.handoff_status,
    deliveryChannel: row.delivery_channel,
    createdAt: toDateSafe(row.created_at),
    lastMessage: row.last_message,
    lastMessageAt: row.last_message_at ? toDateSafe(row.last_message_at) : null,
    messageCount: row.message_count,
    takenOverBy: row.taken_over_by,
    takenOverAt: row.taken_over_at ? toDateSafe(row.taken_over_at) : null,
  }));
}

// ── Newest live conversation preview for the operations workspace ──
// "Live" is based on the latest real message in the last 24 hours, regardless
// of whether KUN, a pending handoff, or a human admin is handling the session.
// This prevents an old, long conversation from remaining selected.
export async function getLiveConversationPreview(
  orgId: string,
): Promise<LiveConversationPreview | null> {
  const result = await db.execute<{
    id: number;
    session_id: string;
    delivery_channel: string;
    handoff_status: "ai" | "pending_handoff" | "human";
    taken_over_by: string | null;
    taken_over_at: Date | null;
  }>(
    sql`
      SELECT c.id, c.session_id, c.delivery_channel, c.handoff_status, c.taken_over_by, c.taken_over_at
      FROM ${conversations} c
      WHERE c.org_id = ${orgId}
        AND EXISTS (
          SELECT 1
          FROM ${messages} m
          WHERE m.conversation_id = c.id
            AND m.org_id = ${orgId}
            AND m.created_at > NOW() - INTERVAL '24 hours'
        )
      ORDER BY (
        SELECT MAX(m.created_at)
        FROM ${messages} m
        WHERE m.conversation_id = c.id
          AND m.org_id = ${orgId}
      ) DESC
      LIMIT 1
    `,
  );

  const conversation = result.rows[0];
  if (!conversation) return null;

  return buildLiveConversationPreview(orgId, conversation);
}

// The conversation row both previews start from
type LiveConversationRow = {
  id: number;
  session_id: string;
  delivery_channel: string;
  handoff_status: "ai" | "pending_handoff" | "human";
  taken_over_by: string | null;
  taken_over_at: Date | null;
};

// Staff name, newest messages and takeover time of one conversation of this org
// Shared by the "newest" preview and the pinned preview, so the two always look the same
async function buildLiveConversationPreview(
  orgId: string,
  conversation: LiveConversationRow,
): Promise<LiveConversationPreview> {
  // Name of the staff member handling a manual chat — Clerk checks they belong to THIS org; never throws
  const takenOverByName =
    conversation.handoff_status === "human" && conversation.taken_over_by
      ? await getOrgMemberFirstName(orgId, conversation.taken_over_by)
      : null;

  const messageResult = await db.execute<{
    id: number;
    role: "user" | "assistant" | "human_agent";
    content: string;
    created_at: Date;
  }>(
    sql`
      SELECT *
      FROM (
        SELECT m.id, m.role, m.content, m.created_at
        FROM ${messages} m
        WHERE m.conversation_id = ${conversation.id}
          AND m.org_id = ${orgId}
                -- id breaks ties: a customer message and KUN's reply are saved in one transaction
        -- and share a timestamp, so without it their order in the transcript could swap
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT ${LIVE_PREVIEW_MESSAGE_LIMIT}
      ) latest_messages
      ORDER BY created_at ASC, id ASC
    `,
  );

  return {
    id: conversation.id,
    sessionId: conversation.session_id,
    deliveryChannel: conversation.delivery_channel,
    handoffStatus: conversation.handoff_status,
    takenOverBy: conversation.taken_over_by,
    takenOverByName,
    takenOverAt: conversation.taken_over_at
      ? toDateSafe(conversation.taken_over_at).toISOString()
      : null,
    messages: messageResult.rows.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      createdAt: toDateSafe(message.created_at).toISOString(),
    })),
  };
}

// ── A conversation the owner pinned to the live workspace ──
// Same 24-hour rule as the newest preview: a conversation with no message in that window is no
// longer "live", so it comes back as null and the dashboard lets go of the pin.
// A missing id and another organization's id look the same: null (rule 59, no enumeration).
export async function getPinnedConversationPreview(
  orgId: string,
  conversationId: number,
): Promise<LiveConversationPreview | null> {
  const result = await db.execute<LiveConversationRow>(
    sql`
      SELECT c.id, c.session_id, c.delivery_channel, c.handoff_status, c.taken_over_by, c.taken_over_at
      FROM ${conversations} c
      WHERE c.id = ${conversationId}
        -- Tenant isolation: the id alone is never enough
        AND c.org_id = ${orgId}
        AND EXISTS (
          SELECT 1
          FROM ${messages} m
          WHERE m.conversation_id = c.id
            AND m.org_id = ${orgId}
            AND m.created_at > NOW() - INTERVAL '24 hours'
        )
      LIMIT 1
    `,
  );

  const conversation = result.rows[0];
  if (!conversation) return null;

  return buildLiveConversationPreview(orgId, conversation);
}

// ── Latest knowledge sources for the compact overview rail ──
// Documents and Isi Manual sections are separate sources, ordered together by
// their latest recorded change. Only three rows are returned for this compact UI.
export async function getRecentKnowledgeItems(
  orgId: string,
): Promise<RecentKnowledgeItem[]> {
  const result = await db.execute<{
    id: number;
    source: "document" | "manual";
    title: string;
    kind: string | null;
    chunk_count: number;
    entry_count: number | null;
    status: string | null;
    updated_at: Date;
  }>(
    sql`
      SELECT *
      FROM (
        SELECT
          d.id,
          'document'::text AS source,
          d.name AS title,
          NULL::text AS kind,
          d.chunk_count AS chunk_count,
          NULL::int AS entry_count,
          d.status AS status,
          d.created_at AS updated_at
        FROM ${documents} d
        WHERE d.org_id = ${orgId}
        -- every status on purpose: the rail shows "Memproses" and "Gagal" too,
        -- so a document that finishes learning flips live instead of appearing late

        UNION ALL

        SELECT
          s.id,
          'manual'::text AS source,
          s.title,
          s.kind,
          (
            SELECT COUNT(*)::int
            FROM ${chunks} c
            WHERE c.org_id = ${orgId}
              AND (
                c.section_id = s.id
                OR c.entry_id IN (
                  SELECT e2.id
                  FROM ${knowledgeEntries} e2
                  WHERE e2.section_id = s.id AND e2.org_id = ${orgId}
                )
              )
          ) AS chunk_count,
          (SELECT COUNT(*)::int FROM ${knowledgeEntries} e WHERE e.section_id = s.id AND e.org_id = ${orgId}) AS entry_count,
          NULL::text AS status,
          s.updated_at
        FROM ${knowledgeSections} s
        WHERE s.org_id = ${orgId}
      ) knowledge_items
      ORDER BY updated_at DESC
      LIMIT 3
    `,
  );

  return result.rows.map((item) => ({
    id: item.id,
    source: item.source,
    title: item.title,
    kind: item.kind,
    chunkCount: item.chunk_count,
    entryCount: item.entry_count,
    status: item.status,
    updatedAt: toDateSafe(item.updated_at).toISOString(),
  }));
}

// ── Paginated conversations — for the conversations dashboard page ──
// Separate from getRecentConversations (overview widget) which stays at LIMIT 10
// Returns rows + total count so the page can render pagination controls
export async function getPaginatedConversations(
  orgId: string,
  page: number = 1,
  limit: number = 20,
): Promise<{
  rows: {
    id: number;
    sessionId: string;
    handoffStatus: HandoffStatus;
    deliveryChannel: DeliveryChannel;
    createdAt: Date;
    lastMessage: string | null;
    lastMessageAt: Date | null;
    messageCount: number;
    takenOverBy: string | null;
    takenOverAt: Date | null;
  }[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const offset = (page - 1) * limit;

  // Run data query and count query in parallel
  const [result, countResult] = await Promise.all([
    db.execute<{
      id: number;
      session_id: string;
      handoff_status: HandoffStatus;
      delivery_channel: DeliveryChannel;
      created_at: Date;
      last_message: string | null;
      last_message_at: Date | null;
      message_count: number;
      taken_over_by: string | null;
      taken_over_at: Date | null;
    }>(
      sql`
        SELECT
          c.id,
          c.session_id,
          c.handoff_status,
          c.delivery_channel,
          c.created_at,
          c.taken_over_by,
          c.taken_over_at,
          (
            SELECT m.created_at
            FROM ${messages} m
            WHERE m.conversation_id = c.id
            ORDER BY m.created_at DESC
            LIMIT 1
          ) AS last_message_at,
          LEFT(
            (
              SELECT m.content
              FROM ${messages} m
              WHERE m.conversation_id = c.id
              ORDER BY m.created_at DESC
              LIMIT 1
            ),
            80
          ) AS last_message,
          (
            SELECT COUNT(*)::int
            FROM ${messages} m
            WHERE m.conversation_id = c.id
          ) AS message_count
        FROM ${conversations} c
        WHERE c.org_id = ${orgId}
        ORDER BY c.created_at DESC, c.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
    ),
    db
      .select({ total: count() })
      .from(conversations)
      .where(eq(conversations.orgId, orgId)),
  ]);

  const total = countResult[0]?.total ?? 0;

  return {
    rows: result.rows.map((row) => ({
      id: row.id,
      sessionId: row.session_id,
      handoffStatus: row.handoff_status,
      deliveryChannel: row.delivery_channel,
      createdAt: toDateSafe(row.created_at),
      lastMessage: row.last_message,
      lastMessageAt: row.last_message_at
        ? toDateSafe(row.last_message_at)
        : null,
      messageCount: row.message_count,
      takenOverBy: row.taken_over_by,
      takenOverAt: row.taken_over_at ? toDateSafe(row.taken_over_at) : null,
    })),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

// ── Single conversation by id — used for live prepend on conversation:new ──
// Same shape as getRecentConversations rows — compatible with ConversationRowType
export async function getConversationById(
  conversationId: number,
  orgId: string,
): Promise<{
  id: number;
  sessionId: string;
  handoffStatus: HandoffStatus;
  deliveryChannel: DeliveryChannel;
  createdAt: Date;
  lastMessage: string | null;
  lastMessageAt: Date | null;
  messageCount: number;
  takenOverBy: string | null;
  takenOverAt: Date | null;
} | null> {
  const result = await db.execute<{
    id: number;
    session_id: string;
    handoff_status: HandoffStatus;
    delivery_channel: DeliveryChannel;
    created_at: Date;
    last_message: string | null;
    last_message_at: Date | null;
    message_count: number;
    taken_over_by: string | null;
    taken_over_at: Date | null;
  }>(
    sql`
      SELECT
        c.id,
        c.session_id,
        c.handoff_status,
        c.delivery_channel,
        c.created_at,
        c.taken_over_by,
        c.taken_over_at,
        (
          SELECT m.created_at
          FROM ${messages} m
          WHERE m.conversation_id = c.id
          ORDER BY m.created_at DESC
          LIMIT 1
        ) AS last_message_at,
        LEFT(
          (
            SELECT m.content
            FROM ${messages} m
            WHERE m.conversation_id = c.id
            ORDER BY m.created_at DESC
            LIMIT 1
          ),
          80
        ) AS last_message,
        (
          SELECT COUNT(*)::int
          FROM ${messages} m
          WHERE m.conversation_id = c.id
        ) AS message_count
      FROM ${conversations} c
      WHERE c.id = ${conversationId}
        AND c.org_id = ${orgId}
      LIMIT 1
    `,
  );

  const row = result.rows[0];
  if (!row) return null;

  return {
    id: row.id,
    sessionId: row.session_id,
    handoffStatus: row.handoff_status,
    deliveryChannel: row.delivery_channel,
    createdAt: toDateSafe(row.created_at),
    lastMessage: row.last_message,
    lastMessageAt: row.last_message_at ? toDateSafe(row.last_message_at) : null,
    messageCount: row.message_count,
    takenOverBy: row.taken_over_by,
    takenOverAt: row.taken_over_at ? toDateSafe(row.taken_over_at) : null,
  };
}

// ── Bot status data — chatbot config + document/chunk counts for status panel ──
// Single query joining chatbots + aggregated document/chunk counts
export async function getBotStatus(orgId: string): Promise<{
  language: string;
  isActive: boolean;
  accentColor: string;
  documentCount: number;
  totalChunks: number;
} | null> {
  // Get chatbot config — one per org
  const [chatbot] = await db
    .select({
      // KUN owns name and tone — only fetch what's still configurable per org
      language: chatbots.language,
      isActive: chatbots.isActive,
      accentColor: chatbots.accentColor,
    })
    .from(chatbots)
    .where(
      // IDOR protection — always scope to orgId
      eq(chatbots.orgId, orgId),
    )
    .limit(1);

  // No chatbot yet — shouldn't happen after Phase 4 auto-seed, but guard anyway
  if (!chatbot) return null;

  // Document and chunk counts in parallel
  const [docResult, chunkResult] = await Promise.all([
    db
      .select({ total: count() })
      .from(documents)
      .where(
        and(
          eq(documents.orgId, orgId),
          // Only count ready documents — processing/failed don't contribute to knowledge base
          eq(documents.status, "ready"),
        ),
      ),
    db.select({ total: count() }).from(chunks).where(eq(chunks.orgId, orgId)),
  ]);

  return {
    ...chatbot,
    documentCount: docResult[0]?.total ?? 0,
    totalChunks: chunkResult[0]?.total ?? 0,
  };
}

// ── Org data — plan + message usage for the live overview ──
export async function getOrgData(
  orgId: string,
): Promise<LiveOverviewSnapshot["organization"] | null> {
  const [org] = await db
    .select({
      slug: orgs.slug,
      messagesUsed: orgs.messagesUsed,
      messagesLimit: orgs.messagesLimit,
      plan: orgs.plan,
      subscriptionStatus: orgs.subscriptionStatus,
    })
    .from(orgs)
    .where(eq(orgs.id, orgId))
    .limit(1);

  if (!org) return null;

  return {
    ...org,
    plan: org.plan === "starter" || org.plan === "pro" ? org.plan : "free",
    // Same cast billing.ts uses — the column is plain text in the database
    subscriptionStatus: org.subscriptionStatus as SubscriptionStatus,
  };
}

// ── Active org count — used on landing page trust strip ──
// No orgId scope — this is a global count for the public homepage
// Counts all orgs that have ever been active (subscriptionStatus != cancelled)
export async function getActiveOrgCount(): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(orgs)
    .where(ne(orgs.subscriptionStatus, "cancelled"));

  return result?.total ?? 0;
}

// ── Insert a notification for the org ──
// Called when Pusher events fire — keeps notification creation co-located with event triggers
export async function createNotification(
  orgId: string,
  type: string,
  title: string,
  body: string,
  conversationId?: number,
): Promise<void> {
  const [row] = await db
    .insert(notifications)
    .values({
      orgId,
      type,
      title,
      body,
      conversationId: conversationId ?? null,
    })
    .returning({ id: notifications.id });

  if (row) {
    // Fire Pusher so open notification panels update live
    const { triggerNotificationNew } = await import("@/lib/pusher");
    await triggerNotificationNew(orgId, {
      id: row.id,
      type,
      title,
      body,
    }).catch(console.error);
  }
}

// ── Average AI response time — AVG(response_time_ms) on assistant messages ──
// Only assistant messages have responseTimeMs — user/human_agent rows are null
// NULL values are automatically excluded from AVG in PostgreSQL
// Returns seconds formatted to 1 decimal — e.g. "1.4s" or null if no data yet
export async function getAvgResponseTime(
  orgId: string,
): Promise<string | null> {
  const [result] = await db
    .select({
      // AVG returns numeric — cast to float, divide to get seconds
      avgMs: sql<number>`AVG(${messages.responseTimeMs})::float`,
    })
    .from(messages)
    .where(
      and(
        eq(messages.orgId, orgId),
        // Only assistant messages have response time — explicit filter for clarity
        eq(messages.role, "assistant"),
      ),
    );

  const avg = result?.avgMs;

  // No assistant messages yet — return null so UI shows fallback
  if (avg == null) return null;

  // Convert ms to seconds, round to 1 decimal
  return `${(avg / 1000).toFixed(1)}s`;
}

// ── Knowledge problems the owner can fix — shown in "Prioritas Sekarang" ──
// Failed documents never reach KUN; stale entries are saved edits that have not synced yet
export async function getKnowledgeHealthCounts(
  orgId: string,
): Promise<LiveOverviewSnapshot["knowledgeHealth"]> {
  const [failedResult, staleResult] = await Promise.all([
    db
      .select({ total: count() })
      .from(documents)
      .where(and(eq(documents.orgId, orgId), eq(documents.status, "failed"))),
    db
      .select({ total: count() })
      .from(knowledgeEntries)
      .where(
        and(
          eq(knowledgeEntries.orgId, orgId),
          // Same rule as the knowledge-health cron: anything not "synced" has not reached KUN
          ne(knowledgeEntries.syncStatus, "synced"),
        ),
      ),
  ]);

  return {
    failedDocumentCount: failedResult[0]?.total ?? 0,
    staleEntryCount: staleResult[0]?.total ?? 0,
  };
}

// ── Whether the owner has filled in the business profile — one primary-key read ──
// Feeds the "Mulai dengan KUN" checklist; the content rule lives in helpers/start-checklist.ts
export async function getProfileSetupState(
  orgId: string,
): Promise<LiveOverviewSnapshot["setup"]> {
  const [row] = await db
    .select({
      about: businessProfiles.about,
      address: businessProfiles.address,
      contacts: businessProfiles.contacts,
      hours: businessProfiles.hours,
      paymentMethods: businessProfiles.paymentMethods,
    })
    .from(businessProfiles)
    // Tenant isolation — the profile is keyed by the org
    .where(eq(businessProfiles.orgId, orgId))
    .limit(1);

  // No row at all means nothing was ever saved
  return { profileHasContent: row ? hasProfileContent(row) : false };
}

// ── Live overview snapshot — shared server seed and protected client refetch ──
// Each source remains its established tenant-scoped query; this only provides one
// stable contract for the redesigned overview.
export async function getLiveOverviewSnapshot(
  orgId: string,
  timezone: string,
): Promise<LiveOverviewSnapshot> {
  const [
    totalMessages,
    messagesToday,
    answeredRate,
    uniqueVisitors,
    avgResponseTime,
    totalHandoffCount,
    totalConversationCount,
    queue,
    bot,
    organization,
    knowledgeHealth,
    setup,
  ] = await Promise.all([
    getTotalMessages(orgId),
    getCustomerMessagesToday(orgId, timezone),
    getAnsweredRate(orgId),
    getUniqueVisitors(orgId),
    getAvgResponseTime(orgId),
    getTotalHandoffCount(orgId),
    getTotalConversationCount(orgId),
    getActiveConversationSummary(orgId),
    getBotStatus(orgId),
    getOrgData(orgId),
    getKnowledgeHealthCounts(orgId),
    getProfileSetupState(orgId),
  ]);

  return createLiveOverviewSnapshot({
    totalMessages,
    messagesToday,
    answeredRate,
    uniqueVisitors,
    avgResponseTime,
    totalHandoffCount,
    totalConversationCount,
    ...queue,
    bot,
    organization,
    knowledgeHealth,
    setup,
  });
}

// ── Find which page a conversation is on — for search deep links ──
// Counts conversations newer than the target (sort order is DESC by createdAt)
// Returns the 1-indexed page number using the same limit as getPaginatedConversations
export async function findConversationPage(
  conversationId: number,
  orgId: string,
  limit: number = 20,
): Promise<number> {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("limit must be a positive integer");
  }

  // Count how many conversations in this org are newer than the target
  // In DESC sort, newer conversations appear first — so position = count of newer rows
  const target = sql`(
    SELECT id, created_at FROM ${conversations}
    WHERE id = ${conversationId} AND org_id = ${orgId}
    LIMIT 1
  )`;

  const [result] = await db
    .select({ position: count() })
    .from(conversations)
    .where(
      and(
        // Always scope to org — tenant isolation  IDOR protection
        eq(conversations.orgId, orgId),
        // Newer than target = appears before it in DESC sort
        sql`(
          ${conversations.createdAt} > (SELECT created_at FROM ${target})
          OR (
            ${conversations.createdAt} = (SELECT created_at FROM ${target})
            AND ${conversations.id} > (SELECT id FROM ${target})
          )
        )`,
      ),
    );

  const position = result?.position ?? 0;
  // position 0 → target is newest → page 1
  // position 20 with limit 20 → target is first item on page 2
  return Math.ceil((position + 1) / limit);
}

// Manual or pending conversations whose newest message is from the customer, within 24 hours
// SQL only selects candidates; whether staff already looked at them is decided by
// helpers/conversation-attention.ts so the rule stays testable
async function getConversationAttentionCandidates(
  orgId: string,
): Promise<ConversationAttentionCandidate[]> {
  const result = await db.execute<{
    id: number;
    handoff_status: string;
    staff_read_at: Date | null;
    last_message_at: Date;
  }>(
    sql`
      SELECT c.id, c.handoff_status, c.staff_read_at, last_msg.created_at AS last_message_at
      FROM ${conversations} c
      CROSS JOIN LATERAL (
        SELECT m.role, m.created_at
        FROM ${messages} m
        WHERE m.conversation_id = c.id
          AND m.org_id = ${orgId}
        -- id breaks ties: messages saved in one transaction share a timestamp
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1
      ) last_msg
      WHERE c.org_id = ${orgId}
        AND c.handoff_status IN ('human', 'pending_handoff')
        AND last_msg.role = 'user'
        AND last_msg.created_at > NOW() - INTERVAL '24 hours'
    `,
  );

  return result.rows.map((row) => ({
    id: row.id,
    handoffStatus: row.handoff_status,
    lastMessageAt: toDateSafe(row.last_message_at),
    staffReadAt: row.staff_read_at ? toDateSafe(row.staff_read_at) : null,
  }));
}

// Conversation ids that are NEW for staff — drives the chat icon dot, sidebar count and "New" pill
// Pending handoffs always count; manual chats clear once a staff member opens them
export async function getHumanUnreadConversationIds(
  orgId: string,
): Promise<number[]> {
  return splitAttention(await getConversationAttentionCandidates(orgId))
    .unreadIds;
}

// Manual chats staff opened but the customer is still waiting on — shown quietly, never as a badge
export async function getAwaitingReplyConversationIds(
  orgId: string,
): Promise<number[]> {
  return splitAttention(await getConversationAttentionCandidates(orgId))
    .awaitingIds;
}

// Records that staff looked at a conversation — the database clock is used on purpose,
// so it compares fairly with message timestamps that also come from the database
export async function markConversationRead(
  conversationId: number,
  orgId: string,
): Promise<void> {
  await db
    .update(conversations)
    .set({ staffReadAt: sql`now()` })
    .where(
      and(
        eq(conversations.id, conversationId),
        // Tenant isolation — a conversation of another org is silently ignored
        eq(conversations.orgId, orgId),
      ),
    );
}

// Deletes messages older than retentionDays across all orgs
// Called by the daily retention cron — reduces PII exposure over time
// Returns count of deleted messages for logging
export async function deleteOldMessages(
  retentionDays: number,
): Promise<number> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - retentionDays);

  // Delete messages older than cutoff — global cleanup, not tenant-scoped
  const result = await db
    .delete(messages)
    .where(lt(messages.createdAt, cutoff))
    .returning({ id: messages.id });

  return result.length;
}
