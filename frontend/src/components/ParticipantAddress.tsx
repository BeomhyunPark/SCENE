import { useState } from "react";
import { reloadQuery } from "../api/queryClient";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";
import { qrPath } from "./qrPath";
import { useEntryAddress } from "./useEntryAddress";
import "./ParticipantAddress.css";

/**
 * 주소·QR (#497, #483 제안 2, A14 #548): the one address operators share, as text or as a QR picture
 * for a 주보, poster, screen or group chat. Since #555 the apply address and the participant address
 * are this one short address: it opens the apply form while applications are open and the sign-in
 * otherwise. Read-only addresses are label-value rows (fe-handoff "박스를 쓰는 때"), not input boxes.
 * 신청서 설정 is on the toolbar and in the empty state (참가 신청 준비), so the dialog does not repeat it.
 */
export function AddressButton({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" size={40} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        주소·QR
      </Button>
      {open ? (
        <ConfirmDialog
          title="주소·QR"
          scroll
          onClose={() => setOpen(false)}
          footer={
            <Button type="button" variant="primary" size={40} onClick={() => setOpen(false)}>
              닫기
            </Button>
          }
        >
          <dl className="address-sheet">
            <EntryAddress eventId={eventId} />
          </dl>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function EntryAddress({ eventId }: { eventId: string }) {
  const { entry, address } = useEntryAddress(eventId);
  const [copied, setCopied] = useState<string | null>(null);

  return (
    <div className="address-sheet__row">
      <dt>참가 주소</dt>
      <dd>
        {entry.isPending ? <p className="address-sheet__hint">불러오는 중이에요.</p> : null}
        {entry.isError ? (
          <>
            <p className="address-sheet__hint">불러오지 못했어요.</p>
            <div className="address-sheet__actions">
              <Button type="button" variant="secondary" size={40} onClick={() => reloadQuery(entry)}>
                다시 시도
              </Button>
            </div>
          </>
        ) : null}
        {address ? (
          <>
            <span className="address-sheet__value" data-testid="entry-address">
              {address}
            </span>
            <p className="address-sheet__hint">신청을 받는 동안은 신청서가, 그 뒤에는 신청한 사람이 들어오는 화면이 열려요.</p>
            <AddressQr value={address} label="참가 주소 QR" />
            {copied ? (
              <p className="address-sheet__hint" role="status">
                {copied}
              </p>
            ) : null}
            <div className="address-sheet__actions">
              <Button
                type="button"
                variant="secondary"
                size={40}
                aria-label="참가 주소 복사"
                onClick={() => {
                  void navigator.clipboard.writeText(address).then(
                    () => setCopied("주소를 복사했어요."),
                    () => setCopied("주소를 복사하지 못했어요."),
                  );
                }}
              >
                주소 복사
              </Button>
              <CopyQrButton value={address} label="참가 주소 QR 복사" file="scene-qr.png" onResult={setCopied} />
            </div>
          </>
        ) : null}
      </dd>
    </div>
  );
}

/** The QR picture of an address, drawn by the same `qrPath` as every other QR (A14, #548). */
function AddressQr({ value, label }: { value: string; label: string }) {
  const { size, d } = qrPath(value);
  return (
    <svg
      className="address-sheet__qr"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      width={160}
      height={160}
      shapeRendering="crispEdges"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={d} fill="#000000" />
    </svg>
  );
}

/**
 * Copies the QR as a PNG for a 주보, poster or group chat. Where the browser blocks image copy,
 * the PNG is downloaded instead, so the operator still gets a picture to paste.
 */
function CopyQrButton({
  value,
  label,
  file,
  onResult,
}: {
  value: string;
  label: string;
  file: string;
  onResult: (message: string) => void;
}) {
  async function copyQr() {
    const { size, d } = qrPath(value);
    try {
      const png = await qrPng(size, d);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      onResult("QR 그림을 복사했어요.");
    } catch {
      const png = await qrPng(size, d).catch(() => null);
      if (!png) {
        onResult("QR을 복사하지 못했어요.");
        return;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(png);
      link.download = file;
      link.click();
      URL.revokeObjectURL(link.href);
      onResult("이 브라우저는 그림 복사를 막아서 QR을 파일로 받았어요.");
    }
  }
  return (
    <Button type="button" variant="secondary" size={40} aria-label={label} onClick={() => void copyQr()}>
      QR 복사
    </Button>
  );
}

/** Draws the QR path on a canvas, 8 px per module, and returns a PNG. */
function qrPng(size: number, d: string): Promise<Blob> {
  const scale = 8;
  const canvas = document.createElement("canvas");
  canvas.width = size * scale;
  canvas.height = size * scale;
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("no canvas"));
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.scale(scale, scale);
  context.fillStyle = "#000000";
  context.fill(new Path2D(d));
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no png"))), "image/png");
  });
}
