import { useMutation, useQuery } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { deleteOwnAccount, getOwnAccountDeletion } from "../api/session";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { blockLabel } from "./watchDeletionLabels";

/**
 * 계정 삭제 (#1394): what goes with the account, or what has to happen first. After it the session is
 * gone, so `onDeleted` leaves the operator screens.
 */
export function AccountDeleteDialog({ onClose, onDeleted }: { onClose: () => void; onDeleted: () => void }) {
  const plan = useQuery({ queryKey: ["operator", "me", "deletion"], queryFn: getOwnAccountDeletion, staleTime: 0 });
  const deleting = useMutation({ mutationFn: deleteOwnAccount, retry: false, onSuccess: onDeleted });
  const blocks = plan.data?.blocks ?? [];
  const going = (plan.data?.spaces ?? []).filter((space) => space.deleted).map((space) => space.name);
  return (
    <ConfirmDialog
      title="계정을 삭제할까요?"
      dismiss="취소"
      onClose={onClose}
      actions={
        <DialogAction variant="danger" loading={deleting.isPending} disabled={!plan.data || blocks.length > 0} onClick={() => deleting.mutate()}>
          삭제
        </DialogAction>
      }
    >
      {plan.isPending ? <p>불러오는 중</p> : null}
      {plan.isError ? <p>불러오지 못했어요.</p> : null}
      {blocks.length > 0 ? (
        <ul className="account-delete__blocks">
          {blocks.map((block, index) => (
            <li key={index}>{blockLabel(block)}</li>
          ))}
        </ul>
      ) : plan.data ? (
        <p>{going.length > 0 ? `${going.join(", ")}도 같이 지워져요. 되돌릴 수 없어요.` : "되돌릴 수 없어요."}</p>
      ) : null}
      {deleting.isError ? (
        <p role="alert">{isApiError(deleting.error, "CONFLICT") ? "지금은 삭제할 수 없어요. 다시 열어 주세요." : "삭제하지 못했어요."}</p>
      ) : null}
    </ConfirmDialog>
  );
}
