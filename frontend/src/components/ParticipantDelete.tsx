import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { deleteParticipant } from "../api/applications";
import { isApiError } from "../api/errors";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { withJosa } from "./josa";
import { useEventOwner } from "./useEventOwner";
import { useSay } from "./eventWordsContext";

/**
 * 참가자 삭제 (#1394): when one person asks the church to delete them, the event's Owner does it here,
 * like 개인정보 삭제 for the whole event (DEC-113). Nothing for anyone else.
 */
export function ParticipantDelete({ eventId, participantId, name }: { eventId: string; participantId: string; name: string }) {
  const owner = useEventOwner(eventId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const t = useSay();
  const deleting = useMutation({
    mutationFn: () => deleteParticipant(eventId, participantId),
    retry: false,
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["events", eventId] });
      navigate(`/events/${eventId}/participants`, { replace: true });
    },
  });
  if (!owner.isOwner || !participantId) return null;
  return (
    <div className="participant-delete">
      <Button variant="danger-text" size={32} onClick={() => setOpen(true)}>
        참가자 삭제
      </Button>
      {open ? (
        <ConfirmDialog
          title={`${withJosa(name, "을/를")} 삭제할까요?`}
          dismiss="취소"
          onClose={() => setOpen(false)}
          actions={
            <DialogAction variant="danger" loading={deleting.isPending} onClick={() => deleting.mutate()}>
              삭제
            </DialogAction>
          }
        >
          <p>{t`신청 내용과 조·체크인 기록까지 모두 지워져요. 되돌릴 수 없어요.`}</p>
          {deleting.isError ? (
            <p role="alert">{isApiError(deleting.error, "FORBIDDEN") ? "Owner만 삭제할 수 있어요." : "삭제하지 못했어요."}</p>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
