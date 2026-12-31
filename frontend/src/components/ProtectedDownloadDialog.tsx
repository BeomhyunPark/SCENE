import { useId, useState, type ReactNode } from "react";
import type { DownloadLock } from "../api/applications";
import { isApiError } from "../api/errors";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { sentenceLines } from "./sentenceLines";
import "./EventCreate.css";
import "./ProtectedDownloadDialog.css";

/** Shortest file password the server takes (ProtectedSheet.PASSWORD_MIN). */
export const PASSWORD_MIN = 6;

/**
 * Before any list leaves the app (#1406): what it is for, and the password the file opens with.
 * The server keeps the purpose with who downloaded whom; the password is never stored.
 */
export function ProtectedDownloadDialog({
  title,
  children,
  onClose,
  onDownload,
}: {
  title: string;
  children?: ReactNode;
  onClose: () => void;
  onDownload: (lock: DownloadLock) => Promise<void>;
}) {
  const id = useId();
  const [purpose, setPurpose] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = purpose.trim().length > 0 && password.length >= PASSWORD_MIN;

  async function download() {
    setBusy(true);
    setError("");
    try {
      await onDownload({ purpose: purpose.trim(), password });
      onClose();
    } catch (caught) {
      setError(
        isApiError(caught, "VALIDATION_FAILED")
          ? "용도와 6자 이상 암호를 넣어 주세요."
          : "다운로드하지 못했어요. 잠시 후 다시 시도해 주세요.",
      );
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      title={title}
      onClose={onClose}
      dismiss="닫기"
      dismissDisabled={busy}
      actions={
        <DialogAction variant="primary" loading={busy} disabled={!ready} onClick={() => void download()}>
          다운로드
        </DialogAction>
      }
    >
      {children}
      <div className="protected-download">
        <div className="event-create__field">
          <label className="event-create__label" htmlFor={`${id}-purpose`}>
            용도
          </label>
          <span className="event-create__control">
            <input
              id={`${id}-purpose`}
              data-autofocus
              value={purpose}
              maxLength={100}
              placeholder="예: 방 배정"
              autoComplete="off"
              onChange={(change) => setPurpose(change.target.value)}
            />
          </span>
        </div>
        <div className="event-create__field">
          <label className="event-create__label" htmlFor={`${id}-password`}>
            파일 암호
          </label>
          <span className="event-create__control">
            <input
              id={`${id}-password`}
              type="password"
              value={password}
              maxLength={64}
              placeholder={`${PASSWORD_MIN}자 이상`}
              autoComplete="new-password"
              onChange={(change) => setPassword(change.target.value)}
            />
          </span>
        </div>
      </div>
      {error ? <p role="alert">{sentenceLines(error)}</p> : null}
    </ConfirmDialog>
  );
}
