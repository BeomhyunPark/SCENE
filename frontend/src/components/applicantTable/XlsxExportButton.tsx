import { useState } from "react";
import { Button } from "../Button";
import { DownloadIcon } from "../Icon";
import { ConfirmDialog, DialogAction } from "../ConfirmDialog";
import { sentenceLines } from "../sentenceLines";
import { buildXlsx } from "./writeXlsx";
import { exportFileName, type SheetGridData } from "./xlsxSheet";

/**
 * "엑셀로 내려받기" on the 참가 현황 toolbar (#846): the table as it is on screen, with its
 * shown columns, search, filters and sorting. One privacy confirmation before each download. The
 * parent decides who sees it (effective DATA_EXPORT). Copy is a draft.
 */
export function XlsxExportButton({
  eventName,
  count,
  read,
}: {
  eventName: string;
  /** People in the table now, for the confirmation. */
  count: number;
  /** The screen's cells, read when the file is made. */
  read: () => SheetGridData;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    try {
      saveFile(await buildXlsx(read()), exportFileName(eventName, new Date()));
    } catch {
      setError("내려받지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setConfirming(false);
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size={40}
        disabled={count === 0}
        onClick={() => {
          setError("");
          setConfirming(true);
        }}
      >
        <DownloadIcon />
        엑셀로 내려받기
      </Button>
      {error ? <p role="alert">{sentenceLines(error)}</p> : null}
      {confirming ? (
        <ConfirmDialog
          title="지금 보이는 명단을 내려받을까요?"
          onClose={() => setConfirming(false)}
          dismiss="닫기"
          dismissDisabled={busy}
          actions={
            <DialogAction variant="primary" loading={busy} onClick={() => void download()}>
              내려받기
            </DialogAction>
          }
        >
          <p>
            화면에 보이는 {count}명의 열 그대로 담겨요. <br />
            이름과 신청 답변이 들어 있으니 행사 준비에만 쓰고, 다른 사람에게 보내지 말고, 다 쓰면 지워 주세요.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
