import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { drawMasked, type MaskBox, type PastePhoto } from "./schedulePastePhotos";

/** Smaller than this (in photo pixels) is a tap, not a drag. */
const DRAG_MIN = 8;

/**
 * One chosen photo, large, with its black boxes (#884). The reader can miss a number: dragging paints
 * another box, and tapping a box takes it away. "완료" keeps the boxes; nothing is sent from here.
 */
export function PhotoMaskEditor({
  photo,
  index,
  word = "사진",
  title = `${word} ${index + 1}`,
  large = false,
  onDone,
  onClose,
}: {
  photo: Pick<PastePhoto, "source" | "boxes">;
  index: number;
  word?: string;
  title?: string;
  /** A written page, whose names have to be read. */
  large?: boolean;
  onDone: (boxes: MaskBox[]) => void;
  onClose: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [boxes, setBoxes] = useState<MaskBox[]>(photo.boxes);
  const [drag, setDrag] = useState<{ x: number; y: number; to: { x: number; y: number } } | null>(null);
  const shown = drag ? [...boxes, rectOf(drag, drag.to)] : boxes;

  useEffect(() => {
    if (canvas.current) drawMasked(canvas.current, photo.source, shown);
  });

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * photo.source.width,
      y: ((event.clientY - rect.top) / rect.height) * photo.source.height,
    };
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag) return;
    const to = point(event);
    const box = rectOf(drag, to);
    setDrag(null);
    if (box.w >= DRAG_MIN || box.h >= DRAG_MIN) {
      setBoxes((current) => [...current, box]);
      return;
    }
    // A tap on a box takes it away (the last one drawn, if boxes overlap).
    const hit = boxes.findLastIndex((b) => to.x >= b.x && to.x <= b.x + b.w && to.y >= b.y && to.y <= b.y + b.h);
    if (hit >= 0) setBoxes((current) => current.filter((_, i) => i !== hit));
  }

  return (
    <ConfirmDialog
      title={title}
      dismiss="취소"
      onClose={onClose}
      touch
      scroll
      portrait={large}
      actions={
        <DialogAction variant="primary" onClick={() => onDone(boxes)}>
          완료
        </DialogAction>
      }
    >
      <canvas
        ref={canvas}
        className="schedule-paste__mask"
        role="img"
        aria-label={`${title}, 가린 곳 ${boxes.length}군데`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          const at = point(event);
          setDrag({ ...at, to: at });
        }}
        onPointerMove={(event) => {
          if (drag) setDrag({ ...drag, to: point(event) });
        }}
        onPointerUp={end}
        onPointerCancel={() => setDrag(null)}
      />
      <p className="schedule-paste__mask-hint">끌어서 가리고, 상자를 누르면 지워요.</p>
    </ConfirmDialog>
  );
}

function rectOf(from: { x: number; y: number }, to: { x: number; y: number }): MaskBox {
  return { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) };
}
