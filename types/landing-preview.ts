// Types for the landing page's dashboard preview — the sample data below is made up, never real tenant data

export type PreviewQueueStatus = "pending_handoff" | "human" | "ai";

export interface PreviewMetric {
  icon: string;
  label: string;
  value: string;
  detail: string;
  // Tailwind classes for the icon tile, written out in full so Tailwind can see them
  tone: string;
}

export interface PreviewQueueRow {
  // Also the seed of the little face, like the real queue
  sessionId: string;
  status: PreviewQueueStatus;
  time: string;
  message: string;
  messageCount: number;
}

export interface PreviewKnowledgeRow {
  typeLabel: string;
  title: string;
  detail: string;
  isDocument: boolean;
}

// How the preview is drawn for the width it was given
export interface PreviewLayout {
  // wide = three columns, compact = header and the robot scene only
  variant: "wide" | "compact";
  // The width the content is built at before it is scaled down
  designWidth: number;
  // container width ÷ design width
  scale: number;
}
