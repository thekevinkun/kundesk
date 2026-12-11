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
