import { Button } from "./Button";

/**
 * "자동 편성" (DEC-103): under the 미배정 heading. Disabled with one line while a group has no leader.
 * The board runs the request and shows the outcome in its notice line.
 */
export function GroupAutoAssign({
  ready,
  running,
  disabled,
  onRun,
}: {
  ready: boolean;
  running: boolean;
  disabled: boolean;
  onRun: () => void;
}) {
  return (
    <div className="event-groups__auto">
      <Button
        type="button"
        variant="secondary"
        size={32}
        loading={running}
        disabled={disabled || !ready}
        aria-describedby={ready ? undefined : "groups-auto-hint"}
        onClick={onRun}
      >
        자동 편성
      </Button>
      {ready ? null : (
        <span className="event-groups__auto-hint" id="groups-auto-hint">
          조마다 조장을 먼저 정해 주세요.
        </span>
      )}
    </div>
  );
}
