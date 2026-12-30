import { useState } from "react";
import { reloadQuery } from "../api/queryClient";
import { Button } from "./Button";
import { CopyButton, type CopyOutcome } from "./CopyButton";
import { ConfirmDialog } from "./ConfirmDialog";
import { QrIcon } from "./Icon";
import { qrPath } from "./qrPath";
import { useEntryAddress } from "./useEntryAddress";
import { ShareCardRow } from "./ShareCardRow";
import "./ParticipantAddress.css";
import { RetryButton } from "./RetryButton";

/**
 * 주소·QR (#497, #483 제안 2, A14 #548): the one address operators share, as text or as a QR picture
 * for a 주보, poster, screen or group chat. Since #555 the apply address and the participant address
 * are this one short address: it opens the apply form while applications are open and the sign-in
 * otherwise. Read-only addresses are label-value rows (fe-handoff "박스를 쓰는 때"), not input boxes.
 * 신청서 설정 is on the toolbar and in the empty state (참가 신청 준비), so the dialog does not repeat it.
 */
export function AddressButton({
  eventId,
  variant = "secondary",
  size = 40,
  label,
}: {
  eventId: string;
  /** 다른 화면에서 이 창의 한 칸을 가리킬 때의 버튼 이름 (책자의 "포스터 넣기"). */
  label?: string;
  variant?: "primary" | "secondary" | "tertiary";
  size?: 32 | 40;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant={variant} size={size} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label ?? (
          <>
            <QrIcon />
            주소·QR
          </>
        )}
      </Button>
      {open ? (
        <ConfirmDialog
          title="주소·QR"
          scroll
          onClose={() => setOpen(false)}
          dismiss="닫기"
        >
          <dl className="address-sheet">
            <EntryAddress eventId={eventId} />
            <ShareCardRow eventId={eventId} />
          </dl>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function EntryAddress({ eventId }: { eventId: string }) {
  const { entry, address } = useEntryAddress(eventId);

  return (
    <div className="address-sheet__row">
      <dt>참가 주소</dt>
      <dd>
        {entry.isPending ? <p className="address-sheet__hint">불러오는 중이에요.</p> : null}
        {entry.isError ? (
          <>
            <p className="address-sheet__hint">불러오지 못했어요.</p>
            <div className="address-sheet__actions">
              <RetryButton onClick={() => reloadQuery(entry)}>
                다시 시도
              </RetryButton>
            </div>
          </>
        ) : null}
        {address ? (
          <>
            <span className="address-sheet__value" data-testid="entry-address">
              {address}
            </span>
            <AddressQr value={address} label="참가 주소 QR" />
            <div className="address-sheet__actions">
              <CopyButton label="주소 복사" aria-label="참가 주소 복사" copy={address} />
              <CopyButton label="QR 복사" aria-label="참가 주소 QR 복사" copy={() => copyQr(address)} />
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
 * Copies the QR as a picture for a 주보, poster or group chat. Where the browser blocks picture
 * copy, the PNG is saved as a file instead (#557 CopyButton shows which one happened).
 */
async function copyQr(value: string): Promise<CopyOutcome | void> {
  const { size, d } = qrPath(value);
  const png = await qrPng(size, d);
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
  } catch {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(png);
    link.download = "scene-qr.png";
    link.click();
    URL.revokeObjectURL(link.href);
    return { label: "파일로 받음", message: "이 브라우저는 그림 복사를 막아서 QR을 파일로 받았어요." };
  }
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
