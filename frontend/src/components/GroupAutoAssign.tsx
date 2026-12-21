import { useQuery } from "@tanstack/react-query";
import { getTaskSuggestAvailable } from "../api/taskSuggest";
import { queryKeys } from "../api/queryKeys";
import { AiButton } from "./AiButton";
import { Button } from "./Button";
import { AiCreditLine } from "./AiCreditLine";
import { useSay } from "./eventWordsContext";

/**
 * "자동 편성" (DEC-103): under the 미배정 heading. Disabled with one line while a group has no leader.
 * The board runs the request and shows the outcome in its notice line. With an AI key on the server the
 * button is the AI one ("AI로 자동 편성") with the credit line; without it the server still distributes
 * by rule, so the button is a plain "자동 편성" with no sparkle or border.
 */
export function GroupAutoAssign({
  ready,
  running,
  disabled,
  onRun,
  eventId,
}: {
  ready: boolean;
  running: boolean;
  disabled: boolean;
  onRun: () => void;
  eventId: string;
}) {
  const t = useSay();
  const aiAvailable = useQuery({
    queryKey: queryKeys.taskSuggest,
    queryFn: ({ signal }) => getTaskSuggestAvailable(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const buttonProps = {
    type: "button" as const,
    variant: "secondary" as const,
    size: 32 as const,
    loading: running,
    // Opens even before every group has a leader, so pairs can be managed; the window's start waits for leaders.
    disabled,
    "aria-describedby": ready ? undefined : "groups-auto-hint",
    onClick: onRun,
  };
  return (
    <div className="event-groups__auto">
      {aiAvailable.data === true ? (
        <AiButton {...buttonProps}>AI로 자동 편성</AiButton>
      ) : (
        <Button {...buttonProps}>자동 편성</Button>
      )}
      {ready ? null : (
        <span className="event-groups__auto-hint" id="groups-auto-hint">
          {t`조마다 조장을 먼저 정해 주세요.`}
        </span>
      )}
      {aiAvailable.data === true ? <AiCreditLine eventId={eventId} /> : null}
    </div>
  );
}
