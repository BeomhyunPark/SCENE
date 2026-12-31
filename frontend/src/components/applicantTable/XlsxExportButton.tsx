import { useState } from "react";
import { downloadApplicationSheet } from "../../api/applications";
import { Button } from "../Button";
import { DownloadIcon } from "../Icon";
import { ProtectedDownloadDialog } from "../ProtectedDownloadDialog";
import { saveFile } from "../saveFile";
import type { SheetGridData } from "./xlsxSheet";

/**
 * "엑셀로 다운로드" on the 참가 현황 toolbar (#846): the table as it is on screen, with its
 * shown columns, search, filters and sorting. The server encrypts it with the operator's password
 * and records the purpose (#1406). The parent decides who sees it (effective DATA_EXPORT).
 */
export function XlsxExportButton({
  eventId,
  count,
  read,
}: {
  eventId: string;
  /** People in the table now, for the confirmation. */
  count: number;
  /** The screen's cells, read when the file is made. */
  read: () => SheetGridData;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" variant="secondary" size={40} disabled={count === 0} onClick={() => setOpen(true)}>
        <DownloadIcon />
        엑셀로 다운로드
      </Button>
      {open ? (
        <ProtectedDownloadDialog
          title="지금 보이는 명단을 다운로드할까요?"
          onClose={() => setOpen(false)}
          onDownload={async (lock) => {
            const file = await downloadApplicationSheet(eventId, lock, read());
            saveFile(file.blob, file.fileName);
          }}
        >
          <p>화면에 보이는 {count}명이 그대로 담겨요.</p>
        </ProtectedDownloadDialog>
      ) : null}
    </>
  );
}
