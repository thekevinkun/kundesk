import * as Sentry from "@sentry/nextjs";
import { getHandedOffConversations } from "@/lib/db/queries/analytics";
import {
  HANDOFF_SCAN_LIMIT,
  getHandoffContext,
  summarizeHandoffQuestions,
} from "@/helpers/handoff-context";
import { detectHandoffRequest } from "@/helpers/security";
import { formatForecastDate } from "@/helpers/quota-forecast";
import HandoffQuestionsCard from "./HandoffQuestionsCard";

interface HandoffQuestionsSectionProps {
  orgId: string;
  timezone: string;
  // Days the card covers
  range: number;
}

// Loads the handed-off conversations, finds the question before each admin request and renders the card
// Rendered inside <Suspense>, so the rest of the page does not wait for it
export default async function HandoffQuestionsSection({
  orgId,
  timezone,
  range,
}: HandoffQuestionsSectionProps) {
  try {
    const conversations = await getHandedOffConversations(
      orgId,
      timezone,
      range,
    );

    // The SAME detector the chat route used, so the first match is the message that triggered the handoff
    const findings = conversations.map((conversation) =>
      getHandoffContext(conversation.messages, detectHandoffRequest),
    );
    const summary = summarizeHandoffQuestions(findings);

    return (
      <HandoffQuestionsCard
        groups={summary.groups.map((group) => ({
          question: group.question,
          count: group.count,
          // Written in business time, like every other date on the page
          lastAskedLabel: formatForecastDate(group.lastAskedAt, timezone),
        }))}
        direct={summary.direct}
        unknown={summary.unknown}
        total={summary.total}
        windowDays={range}
        capped={summary.total >= HANDOFF_SCAN_LIMIT}
      />
    );
  } catch (err) {
    // A streamed section that throws would take the whole page to the error screen;
    // report it and show the card's own error state instead
    Sentry.captureException(err, {
      tags: { area: "analytics-handoff-questions" },
    });
    return (
      <HandoffQuestionsCard
        groups={[]}
        direct={0}
        unknown={0}
        total={0}
        windowDays={range}
        failed
      />
    );
  }
}
