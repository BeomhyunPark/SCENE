import { useEffect, useRef, useState } from "react";
import { ConfirmDialog, DialogAction } from "../../components/ConfirmDialog";
import { SegmentedControl } from "../../components/SegmentedControl";
import { saveFile } from "../../components/saveFile";
import type { Design } from "../compose";
import { PAPER, tooLong, type PrintShape } from "./sizes";
import "./PrintDialog.css";

type Kind = "pdf" | "tenth" | "jpg";
const NAME: Record<PrintShape, string> = { banner: "현수막", poster: "포스터" };

/** 인쇄소에 보낼 파일. 그림은 창을 연 때부터 뒤에서 키우기 시작해, 고르는 동안 준비된다. */
export function PrintDialog({ design, shape, onClose }: { design: Design; shape: PrintShape; onClose: () => void }) {
  const { sizes } = PAPER[shape];
  const [size, setSize] = useState(sizes[0]);
  const [kind, setKind] = useState<Kind>("pdf");
  const [grown, setGrown] = useState(0);
  const [state, setState] = useState<"ready" | "making" | "failed">("ready");
  const large = useRef<Promise<Design> | null>(null);
  const gone = useRef<AbortController | null>(null);

  useEffect(() => {
    const control = new AbortController();
    gone.current = control;
    large.current = import("./printSheet").then(({ enlarged }) => enlarged(design, shape, setGrown, control.signal));
    large.current.catch(() => undefined);
    return () => control.abort();
  }, [design, shape]);

  const kinds: { value: Kind; label: string }[] = [
    ...(tooLong(size) ? [] : [{ value: "pdf" as const, label: shape === "banner" ? "실제 크기 PDF" : "PDF" }]),
    ...(shape === "banner" ? [{ value: "tenth" as const, label: "10분의 1 PDF" }] : []),
    { value: "jpg", label: "JPG" },
  ];
  const picked = kinds.some((one) => one.value === kind) ? kind : kinds[0].value;

  async function make() {
    const { signal } = gone.current!;
    setState("making");
    try {
      const [ready, { printJpg, printPdf }] = [await large.current!, await import("./printSheet")];
      const file = picked === "jpg" ? await printJpg(ready, shape, size) : await printPdf(ready, shape, size, picked === "tenth" ? 0.1 : 1, signal);
      if (signal.aborted) return;
      saveFile(file, `${design.facts.event} ${NAME[shape]} ${size.label}${picked === "tenth" ? " 10분의 1" : ""}.${picked === "jpg" ? "jpg" : "pdf"}`);
      onClose();
    } catch {
      if (!signal.aborted) setState("failed");
    }
  }

  const making = state === "making";
  return (
    <ConfirmDialog
      title={`${NAME[shape]} 다운로드`}
      dismiss="취소"
      onClose={onClose}
      actions={
        <DialogAction variant="primary" loading={making} onClick={() => void make()}>
          {making ? `만드는 중 ${Math.round(grown * 90)}%` : "다운로드"}
        </DialogAction>
      }
    >
      <div className="ed-print">
        <SegmentedControl label="크기" options={sizes.map(({ label }) => ({ value: label, label }))} value={size.label} onChange={(label) => setSize(sizes.find((one) => one.label === label)!)} />
        <SegmentedControl label="파일" options={kinds} value={picked} onChange={setKind} />
        {state === "failed" ? <p role="alert">만들지 못했어요. 다시 시도해 주세요.</p> : null}
      </div>
    </ConfirmDialog>
  );
}
