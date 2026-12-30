import { useRef, useState } from "react";
import { AiButton } from "../AiButton";
import { SpaceAiCreditLine } from "../AiCreditLine";
import { Button } from "../Button";
import { PhotoMaskEditor } from "../PhotoMaskEditor";
import { warmTextReader } from "../schedulePastePhotos";
import { sentenceLines } from "../sentenceLines";
import { PageIcon } from "./PageIcon";
import type { PlanLabels } from "./planMask";
import { PLAN_PAGES_MAX, PLAN_TEXT_MAX, sourceCanvas } from "./planPages";
import type { PlanFiles } from "./usePlanFiles";

export type PlanMode = "files" | "text";

/** "이름 6개와 연락처 4개를 가렸어요." */
function maskedWords(names: number, contacts: number): string {
  const parts = [names > 0 ? `이름 ${names}개` : "", contacts > 0 ? `연락처 ${contacts}개` : ""].filter(Boolean);
  return parts.length > 0 ? `${parts.join("와 ")}를 가렸어요.` : "";
}

export function PlanInput({
  spaceId,
  mode,
  onMode,
  text,
  onText,
  labels,
  files,
  failure,
  onBack,
  onRead,
}: {
  spaceId: string;
  mode: PlanMode;
  onMode: (mode: PlanMode) => void;
  text: string;
  onText: (text: string) => void;
  labels: PlanLabels;
  files: PlanFiles;
  failure: string;
  onBack: () => void;
  onRead: () => void;
}) {
  const chooser = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [editing, setEditing] = useState<{ key: string; index: number; source: HTMLCanvasElement } | null>(null);
  const { pages, busy } = files;
  const byText = mode === "text";
  const tooLong = text.trim().length > PLAN_TEXT_MAX;
  const some = byText ? text.trim() !== "" : pages.length > 0;
  const masked = busy ? "" : maskedWords(labels.names.length, labels.contacts.length);
  const byHand = !byText && !busy && pages.some((page) => page.lines === null);
  const edited = editing ? pages.find((page) => page.key === editing.key) : undefined;

  function open() {
    warmTextReader();
    chooser.current?.click();
  }

  return (
    <section className="event-create__form event-plan__input" aria-label="기획서로 만들기">
      <h2 className="event-create__title">기획서로 만들기</h2>
      <input
        ref={chooser}
        type="file"
        accept="application/pdf,image/*"
        multiple
        hidden
        aria-label="기획서 파일"
        onChange={(event) => {
          const chosen = [...(event.target.files ?? [])];
          // The same file can be chosen again after it was taken out.
          event.target.value = "";
          if (chosen.length > 0) void files.add(chosen);
        }}
      />
      {byText ? (
        <>
          <label className="event-create__field event-plan__text">
            <span className="event-create__label">기획서 글</span>
            <textarea value={text} onChange={(event) => onText(event.target.value)} />
          </label>
          <button type="button" className="event-plan__link event-plan__link--start scene-press scene-press--text" onClick={() => onMode("files")}>
            파일로 넣기
          </button>
        </>
      ) : pages.length > 0 || busy ? (
        <>
          <div className="event-plan__file">
            <span className="event-plan__file-name">{files.name}</span>
            <Button type="button" variant="secondary" size={32} disabled={busy || pages.length >= PLAN_PAGES_MAX} onClick={open}>
              파일 더 넣기
            </Button>
          </div>
          <ul className="event-plan__pages" aria-label="기획서 쪽" aria-busy={busy || undefined}>
            {pages.map((page, index) => (
              <li key={page.key}>
                <button
                  type="button"
                  className="event-plan__page scene-press"
                  aria-label={`${index + 1}쪽 가린 곳 수정하기`}
                  disabled={busy}
                  onClick={() => void sourceCanvas(page).then((source) => setEditing({ key: page.key, index, source }))}
                >
                  <img data-photo src={page.maskedUrl} alt="" width={page.width} height={page.height} />
                </button>
                <button type="button" className="event-plan__page-off scene-press" aria-label={`${index + 1}쪽 빼기`} disabled={busy} onClick={() => files.remove(page.key)}>
                  ×
                </button>
              </li>
            ))}
            {busy ? <li className="event-plan__page-coming" role="status" aria-label="파일을 여는 중이에요" /> : null}
          </ul>
        </>
      ) : (
        <div
          className={`event-plan__drop${over ? " event-plan__drop--over" : ""}`}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            const dropped = [...event.dataTransfer.files];
            if (dropped.length > 0) void files.add(dropped);
          }}
        >
          <PageIcon />
          <span className="event-plan__drop-words">PDF나 사진</span>
          <Button type="button" variant="primary" size={40} onClick={open}>
            파일 고르기
          </Button>
          <button type="button" className="event-plan__link scene-press scene-press--text" onClick={() => onMode("text")}>
            글로 붙여넣기
          </button>
        </div>
      )}
      {some && (masked || byHand) ? (
        <p className="event-plan__masked">
          {masked}
          {byText && labels.names.length > 0 ? <span className="event-plan__names">{labels.names.join(", ")}</span> : null}
          {byHand ? <span className="event-plan__names">사진 속 이름은 쪽을 눌러 직접 가려 주세요.</span> : null}
        </p>
      ) : null}
      {tooLong && byText ? <p className="event-create__error">{PLAN_TEXT_MAX.toLocaleString("ko-KR")}자까지 넣을 수 있어요.</p> : null}
      {!byText && files.note ? (
        <p className="event-create__error" role="alert">
          {files.note}
        </p>
      ) : null}
      {failure ? (
        <p className="event-create__error" role="alert">
          {sentenceLines(failure)}
        </p>
      ) : null}
      <div className="event-create__actions event-plan__actions">
        <Button type="button" variant="secondary" size={40} className="event-create__back" onClick={onBack}>
          이전
        </Button>
        {some ? (
          <>
            <SpaceAiCreditLine spaceId={spaceId} />
            <AiButton type="button" variant="primary" size={40} disabled={(!byText && busy) || (byText && tooLong)} onClick={onRead}>
              AI로 기획서 읽기
            </AiButton>
          </>
        ) : null}
      </div>
      {editing && edited ? (
        <PhotoMaskEditor
          photo={{ source: editing.source, boxes: edited.boxes }}
          index={editing.index}
          title={`${editing.index + 1}쪽`}
          large
          onClose={() => setEditing(null)}
          onDone={(boxes) => {
            setEditing(null);
            void files.saveBoxes(editing.key, boxes);
          }}
        />
      ) : null}
    </section>
  );
}
