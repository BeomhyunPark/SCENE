import { useQuery } from "@tanstack/react-query";
import { getTaskSuggestAvailable } from "../api/taskSuggest";
import { queryKeys } from "../api/queryKeys";
import { AiButton } from "./AiButton";
import { AiCreditLine } from "./AiCreditLine";

/**
 * "자동 편성" (DEC-103): under the 미배정 heading. Disabled with one line while a group has no leader.
 * The board runs the request and shows the outcome in its notice line. The credit line shows only
 * when the server has an AI key (the same switch as the other AI buttons); without it the server
 * still distributes by rule.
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
  const aiAvailable = useQuery({
    queryKey: queryKeys.taskSuggest,
    queryFn: ({ signal }) => getTaskSuggestAvailable(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  return (
    <div className="event-groups__auto">
      <AiButton
        type="button"
        variant="secondary"
        size={32}
        loading={running}
        disabled={disabled || !ready}
        aria-describedby={ready ? undefined : "groups-auto-hint"}
        onClick={onRun}
      >
        자동 편성
      </AiButton>
      {ready ? null : (
        <span className="event-groups__auto-hint" id="groups-auto-hint">
          조마다 조장을 먼저 정해 주세요.
        </span>
      )}
      {aiAvailable.data === true ? <AiCreditLine eventId={eventId} /> : null}
    </div>
  );
}
