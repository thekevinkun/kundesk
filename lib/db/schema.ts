// Full database schema — all 7 tables
// Multi-tenancy: every tenant table has orgId — never query without it
// pgvector: chunks table has embedding column for RAG similarity search
// Handoff fields: included from day one — adding later means migrating live data

import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type {
  ContactItem,
  EntryPrice,
  HoursSchedule,
  PaymentMethod,
  SectionKind,
  SyncStatus,
} from "@/types/knowledge";

// ─── CUSTOM TYPES ───

// pgvector column type — not natively in Drizzle yet, defined as custom
// 1536 dimensions matches text-embedding-3-small output
const vector = (name: string, dimensions: number) =>
  text(name)
    .notNull()
    .$type<string>()
    // stored as string in drizzle, cast to vector in raw SQL queries
    .$defaultFn(() => `[${Array(dimensions).fill("0").join(",")}]`);

// ─── ORGS ───
// Synced from Clerk webhooks — created when a Clerk Organization is created
// This is the root tenant record — everything else belongs to an org
export const orgs = pgTable("orgs", {
  // Clerk's org ID — used as PK so we never have a separate mapping table
  id: text("id").primaryKey(),

  // Used in /chat/[slug] — must be unique across all orgs
  slug: text("slug").notNull().unique(),

  // Display name — synced from Clerk org name
  name: text("name").notNull(),

  // Owner's email — synced from Clerk on org creation, used for transactional emails
  // Avoids Clerk API call on every usage check
  ownerEmail: text("owner_email"),

  // IANA timezone of the business — drives KUN's "current date/time" and opening-hours answers
  // Defaults to WIB; auto-detected once on the owner's first dashboard visit, or set in Settings
  timezone: text("timezone").notNull().default("Asia/Jakarta"),

  // Stamped once auto-detect has run OR the owner picked a timezone manually —
  // null means never detected; once set, auto-detect never touches `timezone` again
  timezoneDetectedAt: timestamp("timezone_detected_at"),

  // Clerk userId of the org creator — used to fetch owner email for transactional emails
  createdBy: text("created_by"),

  // Subscription plan — enforced server-side on every chat message
  plan: text("plan").notNull().default("free"),

  // Subscription state machine: free → active → past_due → suspended → cancelled
  subscriptionStatus: text("subscription_status").notNull().default("free"),

  // When the current billing period ends
  currentPeriodEnd: timestamp("current_period_end"),

  // When the next Midtrans charge will be created by cron
  nextBillingDate: timestamp("next_billing_date"),

  // Last payment method used — for display in billing dashboard
  lastPaymentMethod: text("last_payment_method"),

  // Message usage tracking — atomic increment on every chat message
  messagesUsed: integer("messages_used").notNull().default(0),

  // Message limit — set based on plan, updated on plan change
  messagesLimit: integer("messages_limit").notNull().default(100),

  // Stamped the moment suspendSubscription() fires — starts the 90-day
  // abandonment clock for org-deletion cron. Null while never suspended.
  suspendedAt: timestamp("suspended_at"),

  // Stamped when an admin requests account deletion (explicit path) OR
  // set by the org-purge cron after 90 days suspended (abandonment path).
  // Org keeps full access during the 30-day grace period that follows.
  // Set back to null if the admin cancels deletion.
  deletionRequestedAt: timestamp("deletion_requested_at"),

  // Atomic claim marker for the purge cron. Set only inside a conditional
  // UPDATE that also checks deletionRequestedAt/purgingAt are in the right
  // state, so a cancel-request racing against an in-flight purge can never
  // un-cancel an org that's already being deleted, or vice versa.
  purgingAt: timestamp("purging_at"),

  // Tracks whether this org has ever completed a paid purchase
  // false = first-time discount still applies to both plans
  // true = discount consumed forever, regardless of which plan was bought first
  hasUsedFirstPurchase: boolean("has_used_first_purchase")
    .notNull()
    .default(false),

  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── CHATBOTS ───
// One chatbot per org (Pro allows 3 — enforced at creation time)
// Stores all customization options the business owner configures
export const chatbots = pgTable(
  "chatbots",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),

    // Tenant isolation — every chatbot belongs to exactly one org
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),

    // Custom system prompt — overrides default if set
    systemPrompt: text("system_prompt"),

    // Response language — "id" | "en" | "both"
    language: text("language").notNull().default("id"),

    // Hex color — synced to chat widget and QR code foreground color
    accentColor: text("accent_color").notNull().default("#069494"),

    // Whether the chatbot is currently serving customers
    isActive: boolean("is_active").notNull().default(true),

    // Suggested question chips shown above input before first message
    // Stored as JSON array string — e.g. '["Jam buka?","Menu tersedia?"]'
    // Null = feature disabled, no chips shown
    quickReplies: text("quick_replies"),

    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    // Index on orgId — all chatbot queries are scoped to org
    index("chatbots_org_id_idx").on(table.orgId),
  ],
);

// ─── STAFF PROFILES ───
// One row per person per org (admins AND members) — Kundesk-specific settings for a team member
// Clerk stays the source of truth for identity (name, email, photo) and for ROLE:
// never read permissions from this table, authorization stays requireOrg()/requireOrgAdmin()
// Today only availability lives here; avatar style/color and similar choices arrive with the feature that uses them
export const staffProfiles = pgTable(
  "staff_profiles",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),

    // Tenant isolation — deleting the org deletes its team rows too
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),

    // Clerk userId of the team member
    userId: text("user_id").notNull(),

    // "Siap menerima handoff" — the person's OWN switch, never an online/presence signal
    // Default true so a freshly created row never blocks handoffs by accident
    isAvailable: boolean("is_available").notNull().default(true),

    // When the switch was last changed (database clock) — an "off" only counts until the
    // business day changes, so a switch someone forgot is back on each morning with no cron job.
    // Separate from updatedAt on purpose: later profile edits (avatar etc.) must not keep an old "off" alive
    availabilityChangedAt: timestamp("availability_changed_at")
      .notNull()
      .defaultNow(),

    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    // One row per person per org — also the target of every "upsert my own row"
    uniqueIndex("staff_profiles_org_user_idx").on(table.orgId, table.userId),
    // Backs the chat route's "is anyone available?" count
    index("staff_profiles_org_available_idx").on(
      table.orgId,
      table.isAvailable,
    ),
  ],
);

// ─── DOCUMENTS ───
// Files uploaded by business owners — PDFs, TXTs
// After upload: parsed → chunked → embedded → stored in chunks table
export const documents = pgTable(
  "documents",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),

    // Tenant isolation
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),

    // Original filename — displayed in dashboard documents list
    name: text("name").notNull(),

    // S3 object key — used to download file for processing
    s3Key: text("s3_key").notNull(),

    // Processing state — "processing" | "ready" | "failed"
    status: text("status").notNull().default("processing"),

    // Number of chunks created from this document — shown in dashboard
    chunkCount: integer("chunk_count").notNull().default(0),

    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    // Index on orgId — all document queries are scoped to org
    index("documents_org_id_idx").on(table.orgId),
  ],
);

// ─── BUSINESS PROFILES ───
// One row per org — always-needed facts (hours, contact, payment) that go straight
// into the system prompt on every message instead of competing for retrieval slots
export const businessProfiles = pgTable("business_profiles", {
  // PK = orgId — enforces one profile per org at the DB level
  orgId: text("org_id")
    .primaryKey()
    .references(() => orgs.id, { onDelete: "cascade" }),
  about: text("about"),
  address: text("address"),
  // JSONB typed via $type — Zod validates shape at write time
  contacts: jsonb("contacts").$type<ContactItem[]>().notNull().default([]),
  hours: jsonb("hours").$type<HoursSchedule[]>().notNull().default([]),
  paymentMethods: jsonb("payment_methods")
    .$type<PaymentMethod[]>()
    .notNull()
    .default([]),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ─── KNOWLEDGE SECTIONS ───
// A named group of entries — "Menu Sarapan", "Vaksinasi", "FAQ", "Kebijakan"
export const knowledgeSections = pgTable(
  "knowledge_sections",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    kind: text("kind").$type<SectionKind>().notNull(),
    title: text("title").notNull(),
    // Group-level note, e.g. "Tersedia 07.00 – 10.00"
    note: text("note"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("knowledge_sections_org_sort_idx").on(table.orgId, table.sortOrder),
  ],
);

// ─── KNOWLEDGE ENTRIES ───
// One item: a menu item, service, FAQ pair, policy, promo, or free note
export const knowledgeEntries = pgTable(
  "knowledge_entries",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    sectionId: integer("section_id")
      .notNull()
      .references(() => knowledgeSections.id, { onDelete: "cascade" }),
    // Item name, FAQ question, or policy title
    title: text("title").notNull(),
    // Description, FAQ answer, or policy text
    body: text("body").notNull().default(""),
    // Null for non-priced entries (FAQ, policy, note)
    price: jsonb("price").$type<EntryPrice>(),
    // "Habis hari ini" toggle — chunk stays, wording changes, KUN says "lagi habis"
    isAvailable: boolean("is_available").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    // Whether this row's chunks match its current content
    syncStatus: text("sync_status")
      .$type<SyncStatus>()
      .notNull()
      .default("stale"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("knowledge_entries_org_id_idx").on(table.orgId),
    index("knowledge_entries_section_sort_idx").on(
      table.sectionId,
      table.sortOrder,
    ),
  ],
);

// ─── CHUNKS ───
// The RAG knowledge base — most queried table in the entire app
// HNSW index on embedding column for fast cosine similarity search
export const chunks = pgTable(
  "chunks",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),

    // Tenant isolation — on EVERY chunk, queried first in every similarity search
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),

    // Parent document — now nullable: a chunk belongs to exactly ONE of
    // document / entry / section (enforced by chunks_single_owner_chk)
    documentId: integer("document_id").references(() => documents.id, {
      onDelete: "cascade",
    }), // ← removed .notNull()

    // Chunk of a single form entry (per-item chunk)
    entryId: integer("entry_id").references(() => knowledgeEntries.id, {
      onDelete: "cascade",
    }),

    // Chunk summarising a whole section (list questions like "apa saja menu sarapan?")
    sectionId: integer("section_id").references(() => knowledgeSections.id, {
      onDelete: "cascade",
    }),

    // The actual text content retrieved and injected into the AI prompt
    content: text("content").notNull(),

    // 1536-dimensional vector from text-embedding-3-small
    // Stored as text, cast to vector in raw SQL similarity queries
    embedding: vector("embedding", 1536),

    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    // Index on orgId — first filter in every similarity search
    index("chunks_org_id_idx").on(table.orgId),
    // Index on documentId — used when deleting all chunks for a document
    index("chunks_document_id_idx").on(table.documentId),

    // HNSW index for cosine similarity search — applied manually to Neon,
    // now declared here so future `drizzle-kit generate` calls don't try to drop it.
    index("chunks_embedding_idx")
      .using("hnsw", sql`(embedding::vector(1536)) vector_cosine_ops`)
      .with({ m: 16, ef_construction: 128 }),

    index("chunks_entry_id_idx").on(table.entryId),
    index("chunks_section_id_idx").on(table.sectionId),
    // Exactly one owner per chunk — no orphans, no double-owned rows
    check(
      "chunks_single_owner_chk",
      sql`num_nonnulls(${table.documentId}, ${table.entryId}, ${table.sectionId}) = 1`,
    ),
  ],
);

// ─── CONVERSATIONS ───
// One conversation per customer session
// Handoff fields included from day one — adding later = migrating live data
export const conversations = pgTable(
  "conversations",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),

    // Tenant isolation
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),

    // Browser-generated UUID — identifies the customer's session anonymously
    sessionId: text("session_id").notNull(),

    // Random UUID — used as the public Pusher channel name for the customer widget
    // Unguessable — prevents enumeration of conversation channels by sequential ID
    channelToken: text("channel_token").notNull().default(""),

    // Entry channel — metadata only, RAG pipeline is identical for all channels
    // "web_widget" | "qr_link" | "whatsapp"
    deliveryChannel: text("delivery_channel").notNull().default("web_widget"),

    // Human handoff state machine — "ai" | "human" | "pending_handoff"
    handoffStatus: text("handoff_status").notNull().default("ai"),

    // When a staff member took over — null while AI is handling
    takenOverAt: timestamp("taken_over_at"),

    // Clerk userId of the staff member who took over — null while AI is handling
    takenOverBy: text("taken_over_by"),

    // Permanent analytics flag — set to true the moment any handoff occurs
    // Never reset to false — even if admin returns conversation to AI
    // handoffStatus is live operational state; wasHandedOff is permanent analytics truth
    wasHandedOff: boolean("was_handed_off").notNull().default(false),

    // When staff last opened or replied to this conversation — null until someone does
    // Org-wide on purpose: any staff member opening it counts as read for the whole team
    // Drives "unread" for manual chats only; pending handoffs ignore it and stay flagged
    staffReadAt: timestamp("staff_read_at"),

    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("conversations_org_id_idx").on(table.orgId),
    index("conversations_session_id_idx").on(table.sessionId),
    // Composite — analytics queries filter wasHandedOff + createdAt scoped to org
    index("conversations_org_handoff_created_idx").on(
      table.orgId,
      table.wasHandedOff,
      table.createdAt,
    ),
    // Composite — delivery channel breakdown filter
    index("conversations_org_channel_idx").on(
      table.orgId,
      table.deliveryChannel,
    ),
    // Composite — live handoff status queries (sidebar badge, conversations page)
    // getPendingHandoffCount filters orgId + handoffStatus on every dashboard render
    index("conversations_org_handoff_status_idx").on(
      table.orgId,
      table.handoffStatus,
    ),
  ],
);

// ─── MESSAGES ───
// Every message in every conversation
// orgId stamped directly — avoids JOIN to conversations for tenant isolation
export const messages = pgTable(
  "messages",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),

    // Tenant isolation — stamped directly, no JOIN needed
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),

    // Parent conversation
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),

    // "user" = customer, "assistant" = AI, "human_agent" = staff during handoff
    role: text("role").notNull(),

    // The actual message text
    content: text("content").notNull(),

    // OpenAI tokens consumed — used for usage tracking and billing
    tokensUsed: integer("tokens_used").notNull().default(0),

    // How long the AI took to generate the response — null for user/human_agent messages
    // Recorded in milliseconds, displayed as seconds in dashboard
    responseTimeMs: integer("response_time_ms"),

    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("messages_org_id_idx").on(table.orgId),
    index("messages_conversation_id_idx").on(table.conversationId),
    // Composite — answered rate + response time queries filter orgId + role
    index("messages_org_role_created_idx").on(
      table.orgId,
      table.role,
      table.createdAt,
    ),
  ],
);

// ─── PROCESSED WEBHOOKS ───
// Idempotency table — prevents double-processing on webhook retries
// Midtrans retries notifications multiple times — we check this before processing
export const processedWebhooks = pgTable(
  "processed_webhooks",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),

    // Midtrans order_id or Clerk event_id
    // unique per provider — not globally, since providers can reuse IDs
    externalId: text("external_id").notNull(),

    // "midtrans" | "clerk" — typed, not free text
    source: text("source").notNull(),

    processedAt: timestamp("processed_at").notNull().defaultNow(),
  },
  (table) => [
    // Composite unique — same externalId can exist for different sources
    uniqueIndex("processed_webhooks_source_external_id_idx").on(
      table.source,
      table.externalId,
    ),
  ],
);

// ─── NOTIFICATIONS ───
// Dashboard notifications for business owners — new conversations, handoffs, etc.
// Scoped to org — each owner only sees their own notifications
// In-app only for now — email notifications handled separately
export const notifications = pgTable(
  "notifications",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),

    // Tenant isolation — always filter by orgId first
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),

    // Notification type — drives icon and copy in the UI
    // "conversation_new" | "conversation_takeover" | "handoff_message"
    type: text("type").notNull(),

    // Short title shown in the notification panel
    title: text("title").notNull(),

    // Supporting detail — e.g. the first message or session ID
    body: text("body").notNull().default(""),

    // Reference to the related conversation — for "Lihat" link
    conversationId: integer("conversation_id").references(
      () => conversations.id,
      { onDelete: "set null" },
    ),

    // Whether the owner has seen this notification
    isRead: boolean("is_read").notNull().default(false),

    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    // Index on orgId — all notification queries are scoped to org
    index("notifications_org_id_idx").on(table.orgId),
    // Composite — notifications fetched by org, ordered newest first
    // Replaces standalone isRead index — orgId+createdAt covers the common fetch pattern
    index("notifications_org_created_idx").on(table.orgId, table.createdAt),
  ],
);

// ─── PAYMENTS ───
// Permanent record of every successful payment — source of truth for billing history
// Inserted by the Midtrans webhook handler after activateSubscription succeeds
// Never deleted — billing history must be immutable for accounting purposes
export const payments = pgTable(
  "payments",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    // Nullable + onDelete: "set null" — payments must survive org deletion
    // for accounting retention (see comment above this table). The org-purge
    // cron anonymizes these rows before deleting the org, at which point
    // orgId becomes null rather than the row disappearing.
    orgId: text("org_id").references(() => orgs.id, { onDelete: "set null" }),
    orderId: text("order_id").notNull().unique(),
    plan: text("plan").notNull(),
    amount: integer("amount").notNull(),
    paymentMethod: text("payment_method"),
    redirectUrl: text("redirect_url"),
    paidAt: timestamp("paid_at"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("payments_org_id_idx").on(table.orgId),
    index("payments_paid_at_idx").on(table.paidAt),
    // Enforces at most one "pending" payment per org — DB-level backstop for
    // the TOCTOU race between getPendingPayment and insertPendingPayment.
    // createPayment's catch block already handles the 23505 violation this
    // produces. Confirmed live in Neon; was undocumented until this reconciliation.
    uniqueIndex("payments_org_pending_unique_idx")
      .on(table.orgId)
      .where(sql`status = 'pending'`),
    // Composite index backing getPendingPayment's (org_id, status, created_at)
    // lookup. Previously documented as applied in Phase 15 but was never
    // actually live — confirmed missing during Phase 16 introspection, applied
    // for real via CREATE INDEX in Neon in this session (see follow-up
    // migration file for the historical record of this change).
    index("payments_org_status_created_idx").on(
      table.orgId,
      table.status,
      table.createdAt,
    ),
  ],
);

// ─── PROMO CODES ───
// Time-limited discount codes — created manually via Neon console
// Percentage-based discount applied at checkout, validated server-side
// Never trust discounted price from client — always recalculate server-side
export const promoCodes = pgTable(
  "promo_codes",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    code: text("code").notNull().unique(),
    discountPercent: integer("discount_percent").notNull(),
    applicablePlans: text("applicable_plans"),
    validFrom: timestamp("valid_from").notNull().defaultNow(),
    validUntil: timestamp("valid_until"),
    maxUses: integer("max_uses"),
    usedCount: integer("used_count").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    // Case-insensitive uniqueness — matches validatePromoCode's LOWER() lookup.
    // Live in Neon; previously undeclared here.
    uniqueIndex("promo_codes_code_lower_idx").on(sql`lower(${table.code})`),
    // Live in Neon, previously undeclared anywhere in the codebase.
    check(
      "chk_discount_percent",
      sql`${table.discountPercent} >= 1 AND ${table.discountPercent} <= 100`,
    ),
    check(
      "chk_max_uses",
      sql`${table.maxUses} IS NULL OR ${table.maxUses} >= 0`,
    ),
    check("chk_used_count", sql`${table.usedCount} >= 0`),
  ],
);
