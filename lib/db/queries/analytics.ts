// Analytics queries — deeper than dashboard overview
// All queries scoped to orgId first — tenant isolation, never skip
// Called in parallel from analytics page via Promise.all
// timezone param: IANA timezone string e.g. "Asia/Makassar"
// days param: window length ending today in business time (1 = today only)
// Time-grouped queries use CTEs to pre-compute local timestamps — avoids PostgreSQL
// GROUP BY parameter mismatch error when using AT TIME ZONE with parameterized values

import { eq, and, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { messages } from "@/lib/db/schema";
import type { DeliveryChannel } from "@/types/chat";
import type { HeatmapRow } from "@/types/analytics";
import { toDateSafe } from "@/helpers/format";
import {
  HANDOFF_SCAN_LIMIT,
  HANDOFF_SCAN_MESSAGES,
  type UserMessage,
} from "@/helpers/handoff-context";

// First instant of the window as a naive-UTC timestamp — comparable with created_at,
// which is stored as UTC without a time zone (same convention as the other queries here)
// "Today" and the day boundaries come from the business timezone, so midnight is right
function windowStart(timezone: string, days: number) {
  // Programming-error guard: the page always passes a value from resolveRange
  if (!Number.isInteger(days) || days < 1 || days > 366) {
    throw new Error(`Invalid analytics window: ${days}`);
  }
  return sql`timezone('UTC', timezone(${timezone}, DATE_TRUNC('day', timezone(${timezone}, now())) - make_interval(days => ${days - 1}::int)))`;
}

// created_at filter for the window; previous = the equally long window right before it
// (current: today and the days-1 days before; previous: the days days before that)
function windowFilter(timezone: string, days: number, previous: boolean) {
  if (!previous) return sql`created_at >= ${windowStart(timezone, days)}`;
  return sql`created_at >= ${windowStart(timezone, days * 2)} AND created_at < ${windowStart(timezone, days)}`;
}

// ── Conversation counts in the window — one query feeds every conversation KPI ──
// total = conversations STARTED in the window; handedOff = those that ever asked for staff
export async function getConversationCounts(
  orgId: string,
  timezone: string,
  days: number,
  previous: boolean = false,
): Promise<{ total: number; handedOff: number }> {
  const result = await db.execute<{ total: number; handed_off: number }>(
    sql`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE was_handed_off = true)::int AS handed_off
      FROM conversations
      WHERE org_id = ${orgId}
        AND ${windowFilter(timezone, days, previous)}
    `,
  );

  const row = result.rows[0];
  return { total: row?.total ?? 0, handedOff: row?.handed_off ?? 0 };
}

// ── KPI: Avg response time in the window, in milliseconds (null = no reply in the window) ──
export async function getAvgResponseMs(
  orgId: string,
  timezone: string,
  days: number,
  previous: boolean = false,
): Promise<number | null> {
  const [result] = await db
    .select({
      avgMs: sql<number>`AVG(${messages.responseTimeMs})::float`,
    })
    .from(messages)
    .where(
      and(
        eq(messages.orgId, orgId),
        // NULL responseTimeMs on user/human_agent rows — AVG ignores NULLs automatically
        eq(messages.role, "assistant"),
        sql`${windowFilter(timezone, days, previous)}`,
      ),
    );

  const avgMs = result?.avgMs;
  if (avgMs == null) return null;
  return Math.round(avgMs);
}

// ── Handoff trend — daily handoff count over the window in owner's local timezone ──
// Bucketed by the day the CONVERSATION started, not the day the handoff happened
// CTE pre-computes local_day once — avoids GROUP BY parameter mismatch
export async function getHandoffTrend(
  orgId: string,
  timezone: string,
  days: number,
): Promise<{ date: string; count: number }[]> {
  const result = await db.execute<{ date: string; count: number }>(
    sql`
      WITH local_convos AS (
        SELECT
          DATE_TRUNC('day', timezone(${timezone}, created_at AT TIME ZONE 'UTC')) AS local_day
        FROM conversations
        WHERE
          org_id = ${orgId}
          AND was_handed_off = true
      )
      SELECT
        TO_CHAR(local_day, 'DD/MM') AS date,
        COUNT(*)::int AS count
      FROM local_convos
      WHERE local_day >= DATE_TRUNC('day', timezone(${timezone}, now()))
        - make_interval(days => ${days - 1}::int)
        AND local_day <= DATE_TRUNC('day', timezone(${timezone}, now()))
      GROUP BY local_day
      ORDER BY local_day ASC
    `,
  );

  return result.rows as { date: string; count: number }[];
}

// ── Peak hours — message volume grouped by local hour, not UTC hour ──
// days omitted = every message still stored (the dashboard's hourly view relies on this)
// CTE pre-computes local_hour once — avoids GROUP BY parameter mismatch
export async function getPeakHours(
  orgId: string,
  timezone: string,
  days?: number,
): Promise<number[]> {
  // Empty fragment when no window is requested
  const windowCondition =
    days === undefined
      ? sql``
      : sql`AND created_at >= ${windowStart(timezone, days)}`;

  const result = await db.execute<{ hour: number; count: number }>(
    sql`
      WITH local_msgs AS (
        SELECT
          EXTRACT(HOUR FROM timezone(${timezone}, created_at AT TIME ZONE 'UTC'))::int AS hour
        FROM messages
        WHERE
          org_id = ${orgId}
          AND role = 'user'
          ${windowCondition}
      )
      SELECT
        hour,
        COUNT(*)::int AS count
      FROM local_msgs
      GROUP BY hour
      ORDER BY hour ASC
    `,
  );

  // Initialize all 24 hours to zero — hours with no messages stay 0
  const hours = Array<number>(24).fill(0);
  for (const row of result.rows as { hour: number; count: number }[]) {
    hours[row.hour] = row.count;
  }
  return hours;
}

// ── Top questions — most frequent user messages in the window ──
export async function getTopQuestions(
  orgId: string,
  timezone: string,
  days: number,
): Promise<{ question: string; count: number }[]> {
  const result = await db.execute<{ question: string; count: number }>(
    sql`
      SELECT
        LOWER(TRIM(${messages.content})) AS question,
        COUNT(*)::int AS count
      FROM ${messages}
      WHERE
        ${messages.orgId} = ${orgId}
        AND ${messages.role} = 'user'
        AND ${messages.createdAt} >= ${windowStart(timezone, days)}
        AND LENGTH(TRIM(${messages.content})) >= 5
        AND LENGTH(TRIM(${messages.content})) <= 200
      GROUP BY LOWER(TRIM(${messages.content}))
      ORDER BY count DESC
      LIMIT 50
    `,
  );

  return (result.rows as { question: string; count: number }[]).map((row) => ({
    question: row.question.charAt(0).toUpperCase() + row.question.slice(1),
    count: row.count,
  }));
}

// ── Channel breakdown — conversations started in the window per delivery channel ──
export async function getChannelBreakdown(
  orgId: string,
  timezone: string,
  days: number,
): Promise<{ channel: DeliveryChannel; count: number }[]> {
  const result = await db.execute<{
    channel: DeliveryChannel;
    count: number;
  }>(
    sql`
      SELECT
        delivery_channel AS channel,
        COUNT(*)::int AS count
      FROM conversations
      WHERE org_id = ${orgId}
        AND created_at >= ${windowStart(timezone, days)}
      GROUP BY delivery_channel
      ORDER BY count DESC
    `,
  );

  return result.rows as { channel: DeliveryChannel; count: number }[];
}

// ── Response time trend — daily avg over the window in owner's local timezone ──
// CTE pre-computes local_day once — avoids GROUP BY parameter mismatch
export async function getResponseTimeTrend(
  orgId: string,
  timezone: string,
  days: number,
): Promise<{ date: string; avgMs: number }[]> {
  const result = await db.execute<{ date: string; avg_ms: number }>(
    sql`
      WITH local_msgs AS (
        SELECT
          DATE_TRUNC('day', timezone(${timezone}, created_at AT TIME ZONE 'UTC')) AS local_day,
          response_time_ms
        FROM messages
        WHERE
          org_id = ${orgId}
          AND role = 'assistant'
          AND response_time_ms IS NOT NULL
      )
      SELECT
        TO_CHAR(local_day, 'DD/MM') AS date,
        AVG(response_time_ms)::float AS avg_ms
      FROM local_msgs
      WHERE local_day >= DATE_TRUNC('day', timezone(${timezone}, now()))
        - make_interval(days => ${days - 1}::int)
        AND local_day <= DATE_TRUNC('day', timezone(${timezone}, now()))
      GROUP BY local_day
      ORDER BY local_day ASC
    `,
  );

  return (result.rows as { date: string; avg_ms: number }[]).map((row) => ({
    date: row.date,
    avgMs: Math.round(row.avg_ms),
  }));
}

// ── Activity heatmap — customer messages per weekday and local hour in the window ──
// dow is the ISO weekday (1 = Monday ... 7 = Sunday); helpers/activity-heatmap.ts lays rows on the grid
// CTE pre-computes dow and hour once — avoids GROUP BY parameter mismatch
export async function getActivityHeatmap(
  orgId: string,
  timezone: string,
  days: number,
): Promise<HeatmapRow[]> {
  const result = await db.execute<{ dow: number; hour: number; count: number }>(
    sql`
      WITH local_msgs AS (
        SELECT
          EXTRACT(ISODOW FROM timezone(${timezone}, created_at AT TIME ZONE 'UTC'))::int AS dow,
          EXTRACT(HOUR FROM timezone(${timezone}, created_at AT TIME ZONE 'UTC'))::int AS hour
        FROM messages
        WHERE
          org_id = ${orgId}
          AND role = 'user'
          AND created_at >= ${windowStart(timezone, days)}
      )
      SELECT dow, hour, COUNT(*)::int AS count
      FROM local_msgs
      GROUP BY dow, hour
    `,
  );

  return result.rows as HeatmapRow[];
}

// ── Handed-off conversations started in the window, with their customer messages ──
// Newest first, capped (HANDOFF_SCAN_LIMIT conversations, HANDOFF_SCAN_MESSAGES messages each) so
// one busy org cannot make the page slow. helpers/handoff-context.ts finds the request in them.
// Both tables are filtered by org_id — a conversation id alone is never trusted
export async function getHandedOffConversations(
  orgId: string,
  timezone: string,
  days: number,
): Promise<{ conversationId: number; messages: UserMessage[] }[]> {
  const result = await db.execute<{
    conversation_id: number;
    content: string;
    created_at: Date;
  }>(
    sql`
      WITH handed AS (
        SELECT id
        FROM conversations
        WHERE org_id = ${orgId}
          AND was_handed_off = true
          AND created_at >= ${windowStart(timezone, days)}
        ORDER BY created_at DESC, id DESC
        LIMIT ${HANDOFF_SCAN_LIMIT}
      )
      SELECT conversation_id, content, created_at
      FROM (
        SELECT
          m.conversation_id,
          m.content,
          m.created_at,
          ROW_NUMBER() OVER (
            PARTITION BY m.conversation_id
            ORDER BY m.created_at ASC, m.id ASC
          ) AS rn
        FROM messages m
        JOIN handed h ON h.id = m.conversation_id
        WHERE m.org_id = ${orgId}
          AND m.role = 'user'
      ) numbered
      WHERE rn <= ${HANDOFF_SCAN_MESSAGES}
      ORDER BY conversation_id, rn
    `,
  );

  // Group the flat rows by conversation, keeping their order
  const byConversation = new Map<number, UserMessage[]>();
  for (const row of result.rows) {
    const list = byConversation.get(row.conversation_id) ?? [];
    list.push({ content: row.content, createdAt: toDateSafe(row.created_at) });
    byConversation.set(row.conversation_id, list);
  }

  return [...byConversation.entries()].map(([conversationId, messages]) => ({
    conversationId,
    messages,
  }));
}
