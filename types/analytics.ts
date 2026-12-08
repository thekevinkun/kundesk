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
