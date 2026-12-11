import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { EventDetail } from "../api/events";
import { isApiError } from "../api/errors";
import { activateEvent, activationBlock } from "../api/lifecycle";
import { queryKeys } from "../api/queryKeys";
import { Button, type ButtonSize } from "./Button";
import { sentenceLines } from "./sentenceLines";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { activationBlockText } from "./eventStart";

/**
 * "행사 운영 시작" (DEC-111 §3·§8) with its one confirm, for the event Owner on 행사 설정 and on the 행사 홈
 * first-day card. A refusal shows one line; a date refusal names the server's date.
 */
export function EventStartButton({
  event,
  disabled = false,
  size = 40,
  errorClassName,
}: {
  event: EventDetail;
  disabled?: boolean;
  size?: ButtonSize;
  errorClassName: string;
}) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const start = useMutation({
    mutationFn: () => activateEvent(event.eventId, event.lifecycleVersion),
    onSuccess: async (result) => {
      setConfirming(false);
      queryClient.setQueryData<EventDetail>(queryKeys.event(event.eventId), {
        ...event,
        lifecycleStatus: result.lifecycleStatus,
        lifecycleVersion: result.lifecycleVersion,
      });
      // 현장 운영 and its counts open with the new state.
      await queryClient.invalidateQueries({ queryKey: queryKeys.checkInSummary(event.eventId) });
    },
    onError: (error) => {
      setConfirming(false);
      setFailed(startFailure(error));
      if (isApiError(error, "CONCURRENT_MODIFICATION", "INVALID_STATE_TRANSITION")) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.event(event.eventId) });
      }
    },
  });

  return (
    <>
      <Button
        type="button"
        variant="primary"
        size={size}
        disabled={disabled}
        onClick={() => {
          setFailed(null);
          setConfirming(true);
        }}
      >
        행사 운영 시작
      </Button>
      {failed ? (
        <p className={errorClassName} role="alert">
          {sentenceLines(failed)}
        </p>
      ) : null}
      {confirming ? (
        <ConfirmDialog
          title="행사 운영을 시작할까요?"
          dismiss="취소"
          dismissDisabled={start.isPending}
          onClose={() => setConfirming(false)}
          actions={
            <DialogAction variant="primary" loading={start.isPending} onClick={() => start.mutate()}>
              운영 시작
            </DialogAction>
          }
        >
          <p>시작하면 체크인을 받을 수 있어요.</p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function startFailure(error: unknown): string {
  const block = activationBlock(error);
  if (block) return activationBlockText(block);
  if (isApiError(error, "FORBIDDEN")) return "행사 Owner만 운영을 시작할 수 있어요.";
  if (isApiError(error, "CONCURRENT_MODIFICATION", "INVALID_STATE_TRANSITION")) {
    return "다른 변경이 먼저 반영됐어요. 행사를 다시 불러왔어요.";
  }
  return "운영을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.";
}
