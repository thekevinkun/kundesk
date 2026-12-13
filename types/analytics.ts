// Daily series shapes shared by the Analytics page and its charts

// One day of a count series (messages, handoffs) — "DD/MM" label in business time
export interface DailyCountPoint {
  date: string;
  count: number;
}

// One day of response time — avgMs is null on days without any KUN reply
// null means "no reading", never 0: a zero would draw a fake instant response
export interface ResponseTimePoint {
  date: string;
  avgMs: number | null;
}

// Which Analytics cards the current plan can see — true means unlocked
export interface AnalyticsAccess {
  // Handoff donut, trend and advice (the handoff RATE itself stays a public KPI)
  handoffDetail: boolean;
  // AI-grouped question topics
  topics: boolean;
  // Messages by hour of day
  peakHours: boolean;
  // Change versus the previous period on the KPI cards
  comparison: boolean;
}

// One topic card row: the label, how many customer messages it covers, a few real examples
export interface QuestionCluster {
  topic: string;
  count: number;
  examples: string[];
}

// A frequent customer question with how often it was asked in the window
export interface QuestionRow {
  question: string;
  count: number;
}

// Which questions (by 0-based position in the canonical order) belong to one topic
export interface IndexGroup {
  topic: string;
  indexes: number[];
}

// Where the topics came from — the card only claims "grouped by KUN" for "ai"
export type TopicSource = "ai" | "fallback" | "mock";

export interface TopicsResult {
  clusters: QuestionCluster[];
  source: TopicSource;
}

// The four KPI cards that can show a change versus the previous period
export type KpiKey =
  | "totalConversations"
  | "resolutionRate"
  | "handoffRate"
  | "avgResponseTime";

// A change versus the previous period, ready to show on a card
export interface KpiDelta {
  // Signed text such as "+20%" or "−8,3 poin"
  text: string;
  direction: "up" | "down" | "flat";
  // Whether the move is good or bad for the owner; neutral when neither (e.g. volume)
  tone: "good" | "bad" | "neutral";
}

// One entry per KPI card; null means there is no fair comparison to show
export type KpiDeltas = Record<KpiKey, KpiDelta | null>;

// One row of the heatmap query: ISO weekday (1 = Monday ... 7 = Sunday) and local hour 0-23
export interface HeatmapRow {
  dow: number;
  hour: number;
  count: number;
}

// One cell of the heatmap grid: day 0 = Monday ... 6 = Sunday, hour 0-23
export interface HeatmapCellRef {
  day: number;
  hour: number;
}

// The busiest cell and how many messages it holds
export interface HeatmapPeak extends HeatmapCellRef {
  count: number;
}

// Totals the heatmap card needs, computed once from the grid
export interface HeatmapSummary {
  // All messages in the grid
  total: number;
  // Largest single cell — the scale for the shading
  max: number;
  // Messages per hour of day across all weekdays (24 entries)
  hourly: number[];
  // Busiest cell; null when the grid is empty
  peak: HeatmapPeak | null;
}

// What the quota forecast can say about the current period
export type QuotaForecast =
  // The plan has no usable limit to forecast against
  | { kind: "no-limit" }
  // The period dates are unusable, so nothing honest can be said
  | { kind: "unknown" }
  // The quota is already used up
  | { kind: "full" }
  // Too little time or too few messages to read a pace from
  | { kind: "too-early" }
  // At the current pace the quota lasts until the period ends
  | { kind: "on-track"; dailyPace: number; projected: number }
  // At the current pace the quota runs out before the period ends
  | {
      kind: "will-run-out";
      dailyPace: number;
      projected: number;
      runsOutAt: Date;
      daysLeft: number;
    };

// Everything the quota forecast card needs, already formatted on the server
export interface QuotaForecastView {
  forecast: QuotaForecast;
  // Customer messages counted so far this month
  used: number;
  // Messages the plan allows per month
  limit: number;
  // "1 Jan" — when the counter goes back to zero, written in business time
  resetLabel: string;
  // "21 Des" — only when the quota is forecast to run out, in business time
  runsOutLabel: string | null;
  // A bigger plan exists to move to
  canUpgrade: boolean;
}

// What a handed-off conversation shows about the moments before the customer asked for an admin
export type HandoffContext =
  // The last real question the customer typed before asking for an admin
  | { kind: "question"; question: string }
  // The customer asked for an admin without a real question before it ("halo", or nothing)
  | { kind: "direct" }
  // The request message could not be found (detector changed, or messages already deleted)
  | { kind: "unknown" };

// One conversation's finding; requestedAt is null only when the request message was not found
export interface HandoffFinding {
  requestedAt: Date | null;
  context: HandoffContext;
}

// The same question asked before several handoff requests
export interface HandoffQuestionGroup {
  question: string;
  count: number;
  lastAskedAt: Date;
}

export interface HandoffQuestionSummary {
  // Most repeated first
  groups: HandoffQuestionGroup[];
  // Customers who asked for an admin without a real question first
  direct: number;
  // Conversations where the request message could not be found
  unknown: number;
  // Every handed-off conversation looked at
  total: number;
}

// One row of the handoff questions card, already formatted on the server
export interface HandoffQuestionView {
  question: string;
  // Conversations where this question came right before the admin request
  count: number;
  // "8 Des" — the most recent time, written in business time
  lastAskedLabel: string;
}
