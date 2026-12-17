import { useState } from "react";
import { isApiError } from "../api/errors";
import type { LifecycleStatus } from "../api/events";
import { setParticipantBirthDate } from "../api/participant";
import { BirthDateField } from "./apply/BirthDateField";
import { birthDateProblem } from "./apply/signInRules";
import { Button } from "./Button";
import { sentenceLines } from "./sentenceLines";

/**
 * "생년월일로 들어오게 하기" (DEC-121 §8) in the 수정 서랍. Effective `PARTICIPANT_WRITE` only. For
 * someone whose Kakao does not work, who mistyped their birth date, or the real owner of a phone
 * after a prank application. The operator types the birth date the person told them; the server
 * keeps only its hash, clears the Kakao link and ends the person's sessions. The box empties after
 * saving and the date is never shown again. Two steps in place, so no dialog opens over the drawer.
 */
export function SignInReset({
  eventId,
  participantId,
  eventStatus,
  quiet = false,
  mayWrite,
}: {
  eventId: string;
  participantId: string;
  eventStatus: LifecycleStatus;
  /** The drawer already says the event is closed, so no reason is shown here. */
  quiet?: boolean;
  mayWrite: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [birthDate, setBirthDate] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const blocked =
    eventStatus === "ENDED" || eventStatus === "ARCHIVED"
      ? "끝나거나 보관한 행사는 바꿀 수 없어요."
      : !mayWrite
        ? "참가자 정보를 고칠 권한이 있는 운영자만 바꿀 수 있어요."
        : !participantId
          ? "지금은 바꿀 수 없어요."
          : null;
  const problem = birthDateProblem(birthDate);

  async function save() {
    setTried(true);
    if (problem) return;
    setBusy(true);
    setFailure(null);
    try {
      await setParticipantBirthDate(eventId, participantId, birthDate);
      setBirthDate("");
      setTried(false);
      setOpen(false);
      setDone(true);
    } catch (error) {
      setFailure(saveFailure(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="operation-drawer__field">
      <span className="operation-drawer__label">들어오기</span>
      {open ? (
        <div className="operation-drawer__alert">
          <p>{sentenceLines("본인에게 확인한 생년월일을 넣어 주세요. 카카오 연결을 해제하고, 이름·전화번호·생년월일로 들어오게 해요.")}</p>
          <BirthDateField
            id={`sign-in-reset-${participantId}`}
            value={birthDate}
            required={false}
            error={tried ? problem : null}
            onChange={setBirthDate}
          />
          <div className="operation-drawer__inline-actions">
            <Button type="button" variant="secondary" size={32} disabled={busy} onClick={() => setOpen(false)}>
              취소
            </Button>
            <Button type="button" variant="primary" size={32} loading={busy} onClick={() => void save()}>
              생년월일 저장
            </Button>
          </div>
        </div>
      ) : (
        <>
          {done ? (
            <p className="operation-drawer__saved" role="status">
              생년월일로 들어오게 했어요.
            </p>
          ) : quiet ? null : (
            <p className="operation-drawer__hint">{blocked ?? "카카오로 들어올 수 없는 사람에게 써요."}</p>
          )}
          <div>
            <Button
              type="button"
              variant="secondary"
              size={32}
              disabled={Boolean(blocked)}
              onClick={() => {
                setDone(false);
                setOpen(true);
              }}
            >
              생년월일로 들어오게 하기
            </Button>
          </div>
        </>
      )}
      {failure ? (
        <p className="operation-drawer__alert" role="alert">
          {sentenceLines(failure)}
        </p>
      ) : null}
    </div>
  );
}

function saveFailure(error: unknown): string {
  if (isApiError(error, "FORBIDDEN")) return "바꿀 권한이 없어요.";
  if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) return "끝나거나 보관한 행사는 바꿀 수 없어요.";
  if (isApiError(error, "RESOURCE_NOT_FOUND")) return "참가자를 찾을 수 없어요.";
  if (isApiError(error, "VALIDATION_FAILED")) return "생년월일을 다시 확인해 주세요.";
  return "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";
}
