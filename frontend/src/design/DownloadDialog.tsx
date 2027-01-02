import { useEffect, useRef, useState } from "react";
import { ConfirmDialog, DialogAction } from "../components/ConfirmDialog";
import { fileOf, needsTap, saveFile } from "../components/saveFile";
import { SegmentedControl } from "../components/SegmentedControl";
import type { Design } from "./compose";
import { PIECE_NAME, savePhoto } from "./photo";
import { PAPER, tooLong, type PrintShape } from "./print/sizes";
import "./DownloadDialog.css";

type Use = "photo" | "print";
type Kind = "pdf" | "tenth" | "jpg";

/** 단톡방에 올릴 사진은 누르면 바로, 인쇄소에 보낼 파일은 그림을 키워서. 키우기는 인쇄용을 고른 때부터 뒤에서 시작한다. */
export function DownloadDialog({ design, shape, onClose }: { design: Design; shape: PrintShape; onClose: () => void }) {
  const { sizes } = PAPER[shape];
  const [use, setUse] = useState<Use>("photo");
  const [size, setSize] = useState(sizes[0]);
  const [kind, setKind] = useState<Kind>("pdf");
  const [grown, setGrown] = useState(0);
  /** 파일이면 다 만들었지만 iPhone이 공유 창을 열려면 한 번 더 눌러야 하는 것. */
  const [state, setState] = useState<"ready" | "making" | "failed" | File>("ready");
  const large = useRef<Promise<Design> | null>(null);
  const gone = useRef<AbortController | null>(null);

  useEffect(() => {
    if (use === "photo") return;
    const control = new AbortController();
    gone.current = control;
    large.current = import("./print/printSheet").then(({ enlarged }) => enlarged(design, shape, setGrown, control.signal));
    large.current.catch(() => undefined);
    return () => control.abort();
  }, [design, shape, use]);

  const kinds: { value: Kind; label: string }[] = [
    ...(tooLong(size) ? [] : [{ value: "pdf" as const, label: shape === "banner" ? "실제 크기 PDF" : "PDF" }]),
    ...(shape === "banner" ? [{ value: "tenth" as const, label: "10분의 1 PDF" }] : []),
    { value: "jpg", label: "JPG" },
  ];
  const picked = kinds.some((one) => one.value === kind) ? kind : kinds[0].value;
  const pick =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setState("ready");
    };

  const give = async (saving: Promise<boolean>) => {
    if (await saving) onClose();
  };

  async function makePrint() {
    const { signal } = gone.current!;
    setState("making");
    try {
      const [ready, { printJpg, printPdf }] = [await large.current!, await import("./print/printSheet")];
      const made = picked === "jpg" ? await printJpg(ready, shape, size) : await printPdf(ready, shape, size, picked === "tenth" ? 0.1 : 1, signal);
      if (signal.aborted) return;
      const file = fileOf(made, `${design.facts.event} ${PIECE_NAME[shape]} ${size.label}${picked === "tenth" ? " 10분의 1" : ""}.${picked === "jpg" ? "jpg" : "pdf"}`);
      if (needsTap(file)) return setState(file);
      await give(saveFile(file, file.name));
    } catch {
      if (!signal.aborted) setState("failed");
    }
  }

  function press() {
    if (state instanceof File) return void give(saveFile(state, state.name));
    if (use === "print") return void makePrint();
    try {
      void give(savePhoto(design, shape));
    } catch {
      setState("failed");
    }
  }

  const making = state === "making";
  return (
    <ConfirmDialog
      title={`${PIECE_NAME[shape]} 다운로드`}
      dismiss="취소"
      onClose={onClose}
      actions={
        <DialogAction variant="primary" loading={making} onClick={press}>
          {making ? `만드는 중 ${Math.round(grown * 90)}%` : "다운로드"}
        </DialogAction>
      }
    >
      <fieldset className="ed-download" disabled={making}>
        <SegmentedControl<Use>
          label="용도"
          options={[
            { value: "photo", label: "사진" },
            { value: "print", label: "인쇄용" },
          ]}
          value={use}
          onChange={pick(setUse)}
        />
        {use === "print" ? (
          <>
            <SegmentedControl label="크기" options={sizes.map(({ label }) => ({ value: label, label }))} value={size.label} onChange={pick((label: string) => setSize(sizes.find((one) => one.label === label)!))} />
            <SegmentedControl label="파일" options={kinds} value={picked} onChange={pick(setKind)} />
          </>
        ) : null}
        {state === "failed" ? <p role="alert">만들지 못했어요. 다시 시도해 주세요.</p> : null}
        {state instanceof File ? <p role="status">다 만들었어요.</p> : null}
      </fieldset>
    </ConfirmDialog>
  );
}
