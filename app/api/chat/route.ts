import { AI_MODEL } from "@/lib/constants/ai-models";
import { NextRequest, after } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { trackEvent } from "@/lib/posthog";
import { sendUsageWarningEmail } from "@/lib/email";
import { createNotification } from "@/lib/db/queries/dashboard";
import { retrieveContext, buildSystemPrompt } from "@/lib/ai/rag";
import { getBusinessProfileData } from "@/lib/db/queries/knowledge";
import { isAnyStaffAvailable } from "@/lib/db/queries/staff";
import { ADMIN_UNAVAILABLE_REPLY } from "@/lib/constants/handoff-messages";
import {
  orgs,
  chatbots,
  conversations,
  messages,
  processedWebhooks,
} from "@/lib/db/schema";
import {
  checkChatRateLimit,
  checkChatDailyLimit,
  checkOrgMessageLimit,
  getCachedOrg,
  getCachedChatbot,
  getCachedProfile,
} from "@/lib/redis";
import { failOpenRateLimit } from "@/lib/redis/fail-open";
import {
  triggerOrgEvent,
  triggerConversationMessage,
  triggerUsageUpdated,
} from "@/lib/pusher";
import { detectInjection, detectHandoffRequest } from "@/helpers/security";
import type { ConversationTurn } from "@/types/chat";

// ─── Input validation ───
const chatRequestSchema = z.object({
  message: z.string().min(1).max(1000),
  sessionId: z.string().min(1).max(100),
  orgSlug: z.string().min(1).max(100),
});

// ─── Mock streaming ───
function createMockStream(
  encoder: TextEncoder,
  conversationId: number,
  channelToken: string,
): ReadableStream {
  const mockResponse =
    "Halo! Saya adalah asisten virtual bisnis ini. " +
    "Saat ini sistem berjalan dalam mode pengembangan (mock). " +
    "Dalam mode produksi, saya akan menjawab berdasarkan dokumen bisnis yang telah diupload. " +
    "Ada yang bisa saya bantu?";

  const tokens = mockResponse.split(" ").map((word) => word + " ");

  return new ReadableStream({
    async start(controller) {
      for (const token of tokens) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ token })}\n\n`),
        );
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      // Carry conversationId + channelToken so widget can subscribe to correct channel
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ done: true, conversationId, channelToken })}\n\n`,
        ),
      );
      controller.close();
    },
  });
}

// ─── Real OpenAI streaming ───
function createOpenAIStream(
  systemPrompt: string,
  conversationHistory: ConversationTurn[],
  userMessage: string,
  encoder: TextEncoder,
  conversationId: number,
  channelToken: string,
  onComplete: (
    fullResponse: string,
    responseTimeMs?: number,
    tokensUsed?: number,
  ) => Promise<void>,
  keepAlive: (...sends: Promise<unknown>[]) => void,
): ReadableStream {
  // A customer who leaves mid-reply must not stop the turn: the model call is already paid for,
  // so the reply is still read to the end, saved and counted
  let clientGone = false;

  return new ReadableStream({
    cancel() {
      clientGone = true;
    },
    async start(controller) {
      // Keeps the serverless function alive if the client disconnects before the save is done
      let finish: () => void = () => {};
      keepAlive(new Promise<void>((resolve) => (finish = resolve)));

      // Writing to a stream the client left throws — ignore it instead of failing the turn
      const send = (payload: object) => {
        if (clientGone) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`),
          );
        } catch {
          clientGone = true;
        }
      };
      const close = () => {
        if (clientGone) return;
        try {
          controller.close();
        } catch {
          clientGone = true;
        }
      };

      const OpenAI = (await import("openai")).default;
      const openai = new OpenAI({ apiKey: env.openaiApiKey! });

      const apiMessages = [
        { role: "system" as const, content: systemPrompt },
        ...conversationHistory.map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        })),
        { role: "user" as const, content: userMessage },
      ];

      let fullResponse = "";
      let tokensUsed = 0;
      // Record start time — used to calculate how long OpenAI took to respond
      const startTime = Date.now();

      try {
        const stream = await openai.chat.completions.create({
          model: AI_MODEL,
          // No hidden reasoning: it is billed as output and eats the token cap
          reasoning_effort: "none",
          messages: apiMessages,
          stream: true,
          // Adds a final chunk that carries the token counts
          stream_options: { include_usage: true },
          max_completion_tokens: 600,
          temperature: 0.3,
        });

        for await (const chunk of stream) {
          // Only the final chunk has usage, and its choices array is empty
          if (chunk.usage) tokensUsed = chunk.usage.total_tokens;
          const token = chunk.choices[0]?.delta?.content ?? "";
          if (token) {
            fullResponse += token;
            send({ token });
          }
        }

        await onComplete(fullResponse, Date.now() - startTime, tokensUsed);
        send({ done: true, conversationId, channelToken });
        close();
      } catch (err) {
        // A failed turn leaves NO trace: nothing is saved, counted or announced.
        // The customer saw an error bubble and will retry. Saving only their half of the
        // exchange would charge quota for a reply that never came and make Total Pesan drift
        // away from Kuota Pesan (both count role = 'user' rows).
        // A customer disconnecting is NOT a failure and never lands here.

        // Use OpenAI SDK error classes — more reliable than string matching
        const { APIConnectionError, APIConnectionTimeoutError } =
          await import("openai");
        const isOpenAIError =
          err instanceof APIConnectionError ||
          err instanceof APIConnectionTimeoutError;

        const errorMessage = isOpenAIError
          ? "Mohon maaf, Kak. KUN sedang tidak dapat dihubungi. Silakan coba beberapa saat lagi 🙏"
          : "Terjadi gangguan saat memproses pesanmu. Silakan coba lagi.";

        send({ error: errorMessage });
        close();
        console.error("[chat/stream] OpenAI stream error:", err);
      } finally {
        finish();
      }
    },
  });
}

// Insert a quota webhook marker once per billing period.
// Returns true only when this request won the unique insert.
async function insertQuotaWebhookOnce(externalId: string): Promise<boolean> {
  const inserted = await db
    .insert(processedWebhooks)
    .values({
      externalId,
      source: "system",
    })
    .onConflictDoNothing()
    .returning({ id: processedWebhooks.id });

  return inserted.length > 0;
}

// Check quota thresholds and notify org if needed.
// Returns true only when the 80% warning is newly emitted for this billing period.
async function checkAndNotifyQuotaThresholds(
  orgId: string,
  messagesUsed: number,
  messagesLimit: number,
): Promise<boolean> {
  const now = new Date();
  const billingPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  if (messagesUsed >= messagesLimit) {
    const quotaFullKey = `QUOTA-FULL-${orgId}-${billingPeriod}`;
    const inserted = await insertQuotaWebhookOnce(quotaFullKey);
    if (inserted) {
      await createNotification(
        orgId,
        "quota_full",
        "Kuota pesan habis",
        `Pelanggan tidak dapat chat sampai kuota direset atau plan diupgrade`,
      ).catch(console.error);
    }
    return false;
  } else if (messagesUsed >= Math.floor(messagesLimit * 0.8)) {
    const warnKey = `QUOTA-WARN-${orgId}-${billingPeriod}`;
    const inserted = await insertQuotaWebhookOnce(warnKey);
    if (inserted) {
      await createNotification(
        orgId,
        "quota_warning",
        "Kuota pesan hampir habis",
        `${messagesUsed} dari ${messagesLimit} pesan telah digunakan bulan ini`,
      ).catch(console.error);
      return true;
    }
  }

  return false;
}

// ─── Shared helper — fire usage:updated immediately without a DB read ───
// All three message paths (AI, human, handoff) use this pattern.
// Uses an optimistic count derived from the cached org snapshot + 1.
// Accurate for single-tenant scenarios; dashboard corrects on next stat refetch
// if there is concurrent activity from other sessions.
async function fireUsageUpdated(
  orgId: string,
  currentMessagesUsed: number,
  messagesLimit: number,
): Promise<void> {
  const optimisticUsed = currentMessagesUsed + 1;

  // Fire Pusher immediately — no DB read, dashboard updates without delay
  // Both start at once; the caller decides when to await them
  await Promise.allSettled([
    triggerUsageUpdated(orgId, {
      messagesUsed: optimisticUsed,
      messagesLimit,
    }).catch(console.error),
    checkAndNotifyQuotaThresholds(orgId, optimisticUsed, messagesLimit).catch(
      console.error,
    ),
  ]);
}

// ─── Staff availability — fails OPEN ───
// A broken availability check must never stop a customer from reaching staff:
// on any error the handoff proceeds exactly as it did before this check existed
async function checkStaffAvailable(orgId: string): Promise<boolean> {
  try {
    // Only an explicit false means "nobody available" — anything else keeps handoffs working
    return (await isAnyStaffAvailable(orgId)) !== false;
  } catch (err) {
    console.error("[chat] Failed to check staff availability:", err);
    Sentry.captureException(err, {
      tags: { area: "chat-staff-availability" },
      extra: { orgId },
    });
    return true;
  }
}

// ─── Canned stream ───
// Streams a fixed reply without calling the model, in the same SSE shape as an AI answer
// The reply is saved BEFORE the done event so the serverless function cannot exit mid-write
function createCannedStream(
  text: string,
  encoder: TextEncoder,
  conversationId: number,
  channelToken: string,
  onComplete: (fullResponse: string) => Promise<void>,
): ReadableStream {
  return new ReadableStream({
    async start(controller) {
      // The customer sees the text at once; the save follows
      controller.enqueue(
        encoder.encode(`data: ${JSON.stringify({ token: text })}\n\n`),
      );
      await onComplete(text);
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ done: true, conversationId, channelToken })}\n\n`,
        ),
      );
      controller.close();
    },
  });
}

// ─── Main handler ───
export async function POST(request: NextRequest) {
  const encoder = new TextEncoder();

  const errorResponse = (message: string, status: number) =>
    new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  // ── 1. Parse and validate ──
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON body", 400);
  }

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("Invalid request", 400);
  }

  const { message, sessionId, orgSlug } = parsed.data;

  // Keeps the function alive until the sends finish, without delaying the response
  const keepAlive = (...sends: Promise<unknown>[]) => {
    after(Promise.allSettled(sends));
  };

  // ── 2. IP rate limit ──
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "127.0.0.1";

  // Fails OPEN: if Redis is down or slow the request is allowed (the plan quota in step 8 still
  // comes from Neon). A real "blocked" answer from a working Redis is unchanged.
  const ipLimit = await failOpenRateLimit("chat-ip-limit", () =>
    checkChatRateLimit(ip),
  );
  if (!ipLimit.success) {
    return errorResponse(
      "Terlalu banyak permintaan. Coba lagi dalam 1 menit.",
      429,
    );
  }

  // ── 3. Resolve org — cache first, Neon on miss ──
  // Cached under both slug and orgId keys — TTL 5 minutes
  const org = await getCachedOrg(orgSlug, async () => {
    const [row] = await db
      .select({
        id: orgs.id,
        slug: orgs.slug,
        name: orgs.name,
        plan: orgs.plan,
        subscriptionStatus: orgs.subscriptionStatus,
        messagesUsed: orgs.messagesUsed,
        messagesLimit: orgs.messagesLimit,
        ownerEmail: orgs.ownerEmail,
        timezone: orgs.timezone,
      })
      .from(orgs)
      .where(eq(orgs.slug, orgSlug))
      .limit(1);
    return row ?? null;
  });

  if (!org) {
    return errorResponse("Not found", 404);
  }

  // ── 4. Fetch chatbot — cache first, Neon on miss ──
  // Cached under orgId — TTL 10 minutes
  const chatbot = await getCachedChatbot(org.id, async () => {
    const [row] = await db
      .select({
        id: chatbots.id,
        orgId: chatbots.orgId,
        language: chatbots.language,
        systemPrompt: chatbots.systemPrompt,
        accentColor: chatbots.accentColor,
        quickReplies: chatbots.quickReplies,
        isActive: chatbots.isActive,
      })
      .from(chatbots)
      .where(and(eq(chatbots.orgId, org.id), eq(chatbots.isActive, true)))
      .limit(1);
    return row ?? null;
  });

  if (!chatbot) {
    return errorResponse("Not found", 404);
  }

  // ── 5a. Daily limit per visitor and org ──
  // Runs before the org limit so a blocked visitor takes none of the org's per-minute slots.
  // Covers every path below, including handoff and staff chats, which skip the quota check
  const dayLimit = await failOpenRateLimit("chat-day-limit", () =>
    checkChatDailyLimit(ip, org.id),
  );
  if (!dayLimit.success) {
    return new Response(
      JSON.stringify({
        error:
          "Batas pesan harian sudah tercapai, Kak. Silakan coba lagi nanti atau hubungi bisnis ini langsung 🙏",
        // Tells the chat page not to say "wait a moment"
        limit: "daily",
      }),
      { status: 429, headers: { "Content-Type": "application/json" } },
    );
  }

  // ── 5b. Org rate limit ──
  const orgLimit = await failOpenRateLimit("chat-org-limit", () =>
    checkOrgMessageLimit(org.id),
  );
  if (!orgLimit.success) {
    return errorResponse(
      "Batas pesan organisasi tercapai. Coba lagi nanti.",
      429,
    );
  }

  // ── 6a. Prompt injection ──
  if (detectInjection(message)) {
    const deflectionStream = new ReadableStream({
      start(controller) {
        const deflection =
          "Maaf, saya hanya bisa membantu dengan pertanyaan seputar bisnis ini. " +
          "Ada yang bisa saya bantu?";
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ token: deflection })}\n\n`),
        );
        // Consistent done format — no conversationId/channelToken since
        // injection is detected before conversation creation
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`),
        );
        controller.close();
      },
    });

    return new Response(deflectionStream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  }

  // Fetch conversation + handoffStatus in one query — no second round trip
  const [existingConversation] = await db
    .select({
      id: conversations.id,
      channelToken: conversations.channelToken,
      handoffStatus: conversations.handoffStatus,
    })
    .from(conversations)
    .where(
      and(
        eq(conversations.orgId, org.id),
        eq(conversations.sessionId, sessionId),
      ),
    )
    .limit(1);

  // Derive handoff status directly from the single query above
  // null means no existing conversation yet
  const currentHandoffStatus = existingConversation?.handoffStatus ?? null;

  // ── 6b. Handoff request detection — runs before conversation creation ──
  // Handles both first-message and existing-conversation handoff requests
  // Creates conversation immediately with pending_handoff status if needed
  const handoffRequested = detectHandoffRequest(message);

  // A handoff can only START from AI mode (rule 94); a conversation already with staff falls through to step 7
  const canStartHandoff =
    handoffRequested &&
    (currentHandoffStatus === "ai" || currentHandoffStatus === null);

  // Ask the database only when a handoff could really start; fails open if the check breaks
  const staffAvailable = canStartHandoff
    ? await checkStaffAvailable(org.id)
    : true;

  // Nobody is available: no handoff. The turn continues as a normal KUN turn (steps 8–13)
  // and step 13 answers it with the canned reply instead of calling the model
  const adminUnavailable = canStartHandoff && !staffAvailable;

  if (handoffRequested) {
    // Use already-fetched status — no second DB query
    if (canStartHandoff && staffAvailable) {
      let conversationId: number;
      let channelToken: string;

      if (existingConversation) {
        // Existing conversation — transition to pending_handoff
        conversationId = existingConversation.id;
        channelToken = existingConversation.channelToken;

        await db
          .update(conversations)
          .set({
            handoffStatus: "pending_handoff",
            // Permanent — the customer asked for an admin; record it forever (a request, not a satisfaction signal)
            wasHandedOff: true,
          })
          .where(
            and(
              eq(conversations.id, conversationId),
              eq(conversations.orgId, org.id),
              inArray(conversations.handoffStatus, ["ai", "pending_handoff"]),
            ),
          );
      } else {
        // First message — create conversation directly as pending_handoff
        // No quota check needed — no AI response will be generated
        const inserted = await db
          .insert(conversations)
          .values({
            orgId: org.id,
            sessionId,
            deliveryChannel: "web_widget",
            handoffStatus: "pending_handoff",
            // First message is already a handoff request — flag immediately
            wasHandedOff: true,
            channelToken: crypto.randomUUID(),
          })
          .returning({
            id: conversations.id,
            channelToken: conversations.channelToken,
          });

        if (!inserted[0]) {
          return errorResponse("Failed to create conversation", 500);
        }

        conversationId = inserted[0].id;
        channelToken = inserted[0].channelToken;
      }

      // Notify dashboard — urgent, staff needs to act
      keepAlive(
        createNotification(
          org.id,
          "pending_handoff",
          "Pelanggan meminta bantuan staff",
          `${sessionId.slice(0, 8)}|${message.length > 60 ? message.slice(0, 60) + "..." : message}`,
          conversationId,
        ).catch(console.error),
      );

      // Save first: the dashboard refetches as soon as it hears an event
      // Staff will see this message when they open the conversation
      await db.insert(messages).values({
        orgId: org.id,
        conversationId,
        role: "user",
        content: message,
      });

      keepAlive(
        triggerOrgEvent(org.id, "conversation:takeover", {
          conversationId,
          handoffStatus: "pending_handoff",
        }).catch(console.error),
        triggerConversationMessage(org.id, channelToken, {
          conversationId,
          role: "user",
          content: message,
          handoffStatus: "pending_handoff",
        }).catch(console.error),
      );

      // Increment quota after message saved — Total Pesan and Kuota Pesan must match
      // Intentional: handoff requests are not quota-blocked even when limit is reached.
      // A customer asking for human help at the quota wall must still reach staff —
      // blocking them with a 402 at this moment is worse UX than the billing gap.
      // The atomic guard below still prevents the counter from exceeding the limit.
      await db
        .update(orgs)
        .set({ messagesUsed: sql`${orgs.messagesUsed} + 1` })
        .where(
          and(
            eq(orgs.id, org.id),
            // Same atomic guard as every other customer message path
            sql`${orgs.messagesUsed} < ${orgs.messagesLimit}`,
          ),
        );

      // Fire usage:updated after increment — optimistic count, no extra DB read needed
      keepAlive(fireUsageUpdated(org.id, org.messagesUsed, org.messagesLimit));

      // Track handoff requests — measures how often AI fails to satisfy customers
      trackEvent(org.id, "handoff_requested", {
        delivery_channel: "web_widget",
        is_new_conversation: !existingConversation,
      });

      const pendingStream = new ReadableStream({
        start(controller) {
          const msg =
            "Oke, aku akan menghubungkan kakak dengan staff kami. " +
            "Mohon tunggu sebentar ya kak, staff akan segera membalas pesan kakak. 😊🙏";
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ token: msg })}\n\n`),
          );
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ done: true, conversationId, channelToken, handoffStatus: "pending_handoff" })}\n\n`,
            ),
          );
          controller.close();
        },
      });

      return new Response(pendingStream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      });
    }
  }

  // ── 7. Handoff check — must run before conversation creation and quota check ──
  // Human handoff messages bypass OpenAI entirely — no quota consumed, no phantom conversations
  if (existingConversation) {
    if (
      currentHandoffStatus === "human" ||
      currentHandoffStatus === "pending_handoff"
    ) {
      const conversationId = existingConversation.id;
      const channelToken = existingConversation.channelToken;

      // Save first: the dashboard refetches as soon as it hears an event
      await db.insert(messages).values({
        orgId: org.id,
        conversationId,
        role: "user",
        content: message,
      });

      keepAlive(
        triggerConversationMessage(org.id, channelToken, {
          conversationId,
          role: "user",
          content: message,
          handoffStatus: currentHandoffStatus ?? "human",
        }).catch(console.error),
      );

      // ⚠️ INTENTIONAL: human-mode messages bypass the quota pre-check (Step 8).
      // A frustrated customer who asks for help shouldn't be blocked by a quota wall.
      // They can still message the staff member even if plan limit is reached.
      // The atomic guard below still prevents the counter from *exceeding* the limit,
      // but it doesn't block entry into the human channel.
      // Handoff requests (Step 6b) follow the same bypass logic — see that section.
      await db
        .update(orgs)
        .set({ messagesUsed: sql`${orgs.messagesUsed} + 1` })
        .where(
          and(
            eq(orgs.id, org.id),
            // Same atomic guard as AI mode — never exceed limit
            sql`${orgs.messagesUsed} < ${orgs.messagesLimit}`,
          ),
        );

      keepAlive(fireUsageUpdated(org.id, org.messagesUsed, org.messagesLimit));

      // Silent stream — no AI message, just done signal with handoff status
      // Customer sees their bubble, nothing else — like WhatsApp human handoff
      const holdingStream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                done: true,
                conversationId,
                channelToken,
                handoffStatus: currentHandoffStatus,
              })}\n\n`,
            ),
          );
          controller.close();
        },
      });

      return new Response(holdingStream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      });
    }
  }

  // ── 8. Plan limit check ──
  // ⚠️ Critical: Re-fetch messagesUsed from DB, NOT from cached org (from Step 3).
  // The cached org snapshot is 5 minutes old. Between Step 3 and now, other
  // sessions may have sent messages and incremented messagesUsed.
  // Using stale cache here would allow overage: e.g., cache shows 98/100,
  // we allow message #99, but meantime another session sent #99, #100, #101.
  // Fresh fetch ensures we see the true current count and enforce the limit atomically.
  const [freshOrgQuota] = await db
    .select({
      messagesUsed: orgs.messagesUsed,
      messagesLimit: orgs.messagesLimit,
    })
    .from(orgs)
    .where(eq(orgs.id, org.id))
    .limit(1);

  if (!freshOrgQuota) {
    return errorResponse("Organization not found", 404);
  }

  if (freshOrgQuota.messagesUsed >= freshOrgQuota.messagesLimit) {
    // Fire quota-full notification once per billing period — not on every blocked request
    // Key includes year+month so it resets automatically after the monthly cron zeros usage
    const now = new Date();
    const billingPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const quotaFullKey = `QUOTA-FULL-${org.id}-${billingPeriod}`;

    // Await idempotency check — fire-and-forget risks losing the notification
    // if the serverless function exits before the promise resolves
    const inserted = await insertQuotaWebhookOnce(quotaFullKey);
    if (inserted) {
      await createNotification(
        org.id,
        "quota_full",
        "Kuota pesan habis",
        `Pelanggan tidak dapat chat sampai kuota direset atau plan diupgrade`,
      ).catch(console.error);
    }

    return errorResponse(
      "Batas pesan bulanan telah tercapai. Silakan upgrade plan Anda.",
      402,
    );
  }

  // ⚠️ Atomic guard pattern: The WHERE clause `messagesUsed < messagesLimit`
  // is checked INSIDE the SQL UPDATE — not fetched-then-compared-then-updated.
  // This prevents race conditions: two concurrent requests both see messagesUsed: 99,
  // both increment to 100 without exceeding the limit. The database enforces it atomically.
  // Used in handleStreamComplete (Step 13) and handoff paths (Step 6b/7).

  // ── 9. Resolve or create conversation ──
  let conversationId: number;
  let channelToken: string;

  if (existingConversation) {
    conversationId = existingConversation.id;
    channelToken = existingConversation.channelToken;
  } else {
    // First message — create new conversation with unguessable channel token
    const inserted = await db
      .insert(conversations)
      .values({
        orgId: org.id,
        sessionId,
        deliveryChannel: "web_widget",
        handoffStatus: "ai",
        // UUID token used as public Pusher channel — unguessable, prevents enumeration
        channelToken: crypto.randomUUID(),
      })
      .returning({
        id: conversations.id,
        channelToken: conversations.channelToken,
      });

    if (!inserted[0]) {
      return errorResponse("Failed to create conversation", 500);
    }

    conversationId = inserted[0].id;
    channelToken = inserted[0].channelToken;

    trackEvent(org.id, "conversation_started", {
      delivery_channel: "web_widget",
    });

    // Notify dashboard — bell increments live
    keepAlive(
      triggerOrgEvent(org.id, "conversation:new", {
        conversationId,
        sessionId,
      }).catch(console.error),
    );

    // Notification — only on truly new conversations, shows customer's first message
    keepAlive(
      createNotification(
        org.id,
        "conversation_new",
        "Percakapan baru dimulai",
        `${sessionId.slice(0, 8)}|${message.length > 60 ? message.slice(0, 60) + "..." : message}`,
        conversationId,
      ).catch(console.error),
    );
  }

  // ── 10. Fetch conversation history ──
  const recentMessages = await db
    .select({ role: messages.role, content: messages.content })
    .from(messages)
    .where(
      and(
        eq(messages.orgId, org.id),
        eq(messages.conversationId, conversationId),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(6);

  // ⚠️ Role remapping: human_agent → assistant before OpenAI
  // The database stores messages with role: "user" | "assistant" | "human_agent".
  // OpenAI API only accepts "user" | "assistant" at runtime — it will throw if it sees "human_agent".
  // We remap because: during a human handoff, the staff member's replies are stored as "human_agent"
  // to preserve who-said-what history on the dashboard. But when KUN resumes (after return),
  // KUN needs context of what was said during the handoff. Remapping to "assistant" lets KUN
  // reason over it without breaking OpenAI's role contract.
  const conversationHistory = recentMessages.reverse().map((m) => ({
    role: (m.role === "human_agent" ? "assistant" : m.role) as
      | "user"
      | "assistant",
    content: m.content,
  }));

  // ── 11. RAG context + business profile ──
  // Independent lookups — run in parallel so the profile adds no extra latency.
  // A profile failure must never break chat: fall back to "no profile" (the prompt is then unchanged)
  const [contextChunks, profile, adminAvailable] = await Promise.all([
    // Same rule as the profile below: a retrieval failure must not break chat. KUN answers with
    // no context (its normal "I don't have that information" path) and Sentry gets the error.
    // The canned reply never uses the knowledge base, so skip the embedding call (it costs money)
    (adminUnavailable
      ? Promise.resolve<string[]>([])
      : retrieveContext(message, org.id)
    ).catch((err: unknown) => {
      console.error("[chat] Failed to retrieve context:", err);
      Sentry.captureException(err, {
        tags: { area: "chat-retrieval" },
        extra: { orgId: org.id },
      });
      return [];
    }),

    getCachedProfile(org.id, () => getBusinessProfileData(org.id)).catch(
      (err: unknown) => {
        console.error("[chat] Failed to load business profile:", err);
        return { block: null, hours: [] };
      },
    ),

    // Is anyone on the team switched on? Decides whether the prompt may offer "hubungi admin".
    // Fails open (true), and a canned turn already knows the answer is no — no second query
    adminUnavailable ? Promise.resolve(false) : checkStaffAvailable(org.id),
  ]);

  // ── 12. Build system prompt ──
  // Build system prompt — KUN's identity is hardcoded in buildSystemPrompt
  // Only language, systemPrompt, and accentColor come from per-org config
  const systemPrompt = buildSystemPrompt(
    {
      language: chatbot.language as "id" | "en" | "both",
      accentColor: chatbot.accentColor,
      systemPrompt: chatbot.systemPrompt,
      quickReplies: (() => {
        try {
          if (!chatbot.quickReplies) return null;
          const parsed: unknown = JSON.parse(chatbot.quickReplies);
          return Array.isArray(parsed) &&
            parsed.every((v) => typeof v === "string")
            ? parsed
            : null;
        } catch {
          return null;
        }
      })(),
    },
    contextChunks,
    {
      timeZone: org.timezone,
      profileBlock: profile.block,
      hours: profile.hours,
      // conversationHistory is built in step 10, before this call — length 0 means this is turn 1
      isFirstMessage: conversationHistory.length === 0,
      // false removes the "type hubungi admin" hint from KUN's fallback
      adminAvailable,
    },
  );

  // ── 13. Stream ──
  // The handler must run ONCE per request. If the client disconnects while the save is running,
  // the stream's `done` event can't be sent; that throw lands in the stream's error path, which
  // calls this handler again and would store and count the customer's message twice.
  let completionStarted = false;

  const handleStreamComplete = async (
    assistantResponse: string,
    responseTimeMs?: number,
    tokensUsed?: number,
  ) => {
    if (completionStarted) return;
    completionStarted = true;

    try {
      const newMessagesUsed = freshOrgQuota.messagesUsed + 1;

      // ⚠️ CRITICAL: DB transaction FIRST, Pusher AFTER (Phase 14 lesson)
      // The LLM stream is already done at this point. The perceived latency is not from the DB
      // write (which is ~ms) — it's from the 5–15s streaming time, which already happened.
      // Firing Pusher AFTER the transaction guarantees that TanStack Query refetches
      // (triggered by Pusher events) read *committed* data, not stale state. This eliminates
      // the off-by-one race where stat cards lag one message behind.
      await db.transaction(async (tx) => {
        await tx.insert(messages).values({
          orgId: org.id,
          conversationId,
          role: "user",
          content: message,
        });

        if (assistantResponse) {
          await tx.insert(messages).values({
            orgId: org.id,
            conversationId,
            role: "assistant",
            content: assistantResponse,
            responseTimeMs: responseTimeMs ?? null,
            tokensUsed: tokensUsed ?? 0,
          });
        }

        // Atomic increment — SQL-level guard prevents exceeding limit under concurrency
        await tx
          .update(orgs)
          .set({ messagesUsed: sql`${orgs.messagesUsed} + 1` })
          .where(
            and(
              eq(orgs.id, org.id),
              sql`${orgs.messagesUsed} < ${orgs.messagesLimit}`,
            ),
          );
      });

      // Fire both AFTER transaction — refetches triggered by these events
      // read committed data, eliminating off-by-one and stale-read races
      keepAlive(
        triggerOrgEvent(org.id, "conversation:message", {
          conversationId,
          role: "assistant",
          handoffStatus: "ai",
        }).catch(console.error),
        triggerUsageUpdated(org.id, {
          messagesUsed: newMessagesUsed,
          messagesLimit: freshOrgQuota.messagesLimit,
        }).catch(console.error),
      );

      trackEvent(org.id, "chat_message_sent", {
        delivery_channel: "web_widget",
        ai_mode: env.aiMode,
      });

      // Quota threshold checks and usage warning email — run in background, non-blocking
      const quotaCheck = checkAndNotifyQuotaThresholds(
        org.id,
        newMessagesUsed,
        freshOrgQuota.messagesLimit,
      )
        .then(async (shouldSendEmail) => {
          if (shouldSendEmail) {
            // No owner email on file: nobody to warn, so skip instead of mailing an empty address
            if (!org.ownerEmail) {
              console.warn(
                `[chat] Usage warning not emailed — org ${org.id} has no owner email`,
              );
              return;
            }
            await sendUsageWarningEmail(
              org.ownerEmail,
              org.name ?? "",
              newMessagesUsed,
              freshOrgQuota.messagesLimit,
              env.logoUrl,
            ).catch((err) =>
              console.error("[chat] Failed to send usage warning email:", err),
            );
          }
        })
        .catch(console.error);
      keepAlive(quotaCheck);
    } catch (err) {
      console.error("[chat] Failed to save messages after stream:", err);
    }
  };

  // Admin switched off: answer with the canned reply (mock mode too, so it can be tested without OpenAI)
  // It goes through the same one-shot handler as an AI turn, so the message is stored and counted
  if (adminUnavailable) {
    return new Response(
      createCannedStream(
        ADMIN_UNAVAILABLE_REPLY,
        encoder,
        conversationId,
        channelToken,
        handleStreamComplete,
      ),
      {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      },
    );
  }

  const stream =
    env.aiMode === "mock"
      ? createMockStream(encoder, conversationId, channelToken)
      : createOpenAIStream(
          systemPrompt,
          conversationHistory,
          message,
          encoder,
          conversationId,
          channelToken,
          handleStreamComplete,
          keepAlive,
        );

  if (env.aiMode === "mock") {
    handleStreamComplete(
      "Mock response — AI mode is set to mock. Switch KUNDESK_AI_MODE=openai for real responses.",
    ).catch(console.error);
  }

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
