import * as Sentry from "@sentry/nextjs";
import TopQuestionsCard from "./TopQuestionsCard";
import { getTopQuestions } from "@/lib/db/queries/analytics";
import { clusterTopQuestions } from "@/lib/ai/cluster";

interface TopicsSectionProps {
  orgId: string;
  timezone: string;
  // Days the question list covers
  range: number;
}

// Loads and groups the customer questions, then renders the card
// Rendered inside <Suspense>, so the rest of the page does not wait for the model
export default async function TopicsSection({
  orgId,
  timezone,
  range,
}: TopicsSectionProps) {
  try {
    const rows = await getTopQuestions(orgId, timezone, range);
    const { clusters, source } = await clusterTopQuestions(orgId, rows);

    return (
      <TopQuestionsCard
        questions={clusters}
        source={source}
        windowDays={range}
      />
    );
  } catch (err) {
    // A streamed section that throws would take the whole page down to the error screen;
    // report it and show the card's own error state instead
    Sentry.captureException(err, { tags: { area: "analytics-topics" } });
    return <TopQuestionsCard questions={[]} windowDays={range} failed />;
  }
}
