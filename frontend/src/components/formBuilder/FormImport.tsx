import { useRef, useState } from "react";
import { IMPORTED_FORM } from "../../mocks/fixtures/importedForm";
import { AiButton } from "../AiButton";
import { AiCreditLine } from "../AiCreditLine";
import { Button } from "../Button";
import { PASTE_PHOTOS_MAX, preparePhoto, type PastePhoto } from "../schedulePastePhotos";
import { TYPE_LABELS } from "./questionDraft";
import { importRows, type ImportedForm, type ImportedQuestion } from "./importedForm";
import "../EventGroups.css";
import "../SchedulePaste.css";
import "../EventSchedule.css";
import "./FormImport.css";

export function ImportPanel({ eventId, onRead }: { eventId: string; onRead: (form: ImportedForm) => void }) {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<PastePhoto[]>([]);
  const [reading, setReading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function choose(files: File[]) {
    for (const [index, file] of files.slice(0, PASTE_PHOTOS_MAX - photos.length).entries()) {
      const photo = await preparePhoto(file, `${Date.now()}-${index}`);
      setPhotos((current) => [...current, photo]);
    }
  }
  return (
    <section className="form-import__input" aria-label="쓰던 구글 폼 옮기기">
      <div className="schedule-paste__photos">
        {photos.length > 0 ? (
          <ul className="schedule-paste__thumbs" aria-label="고른 캡처">
            {photos.map((photo, index) => (
              <li key={photo.key} className="schedule-paste__thumb">
                <button type="button" className="schedule-paste__thumb-open scene-press" aria-label={`캡처 ${index + 1} 크게 보기`}>
                  <img src={photo.url} alt={`캡처 ${index + 1}`} />
                </button>
                <button
                  type="button"
                  className="schedule-paste__thumb-remove scene-press"
                  aria-label={`캡처 ${index + 1} 빼기`}
                  onClick={() => setPhotos((current) => current.filter((item) => item.key !== photo.key))}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <input
          ref={input}
          className="event-groups__visually-hidden"
          type="file"
          accept="image/*"
          multiple
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void choose(files);
          }}
        />
        <Button type="button" variant="secondary" size={40} disabled={reading || photos.length >= PASTE_PHOTOS_MAX} onClick={() => input.current?.click()}>
          캡처 고르기
        </Button>
      </div>
      <label className="event-schedule__field form-import__text">
        <span className="event-schedule__label">복사한 글</span>
        <textarea className="event-schedule__input event-schedule__textarea" value={text} onChange={(event) => setText(event.target.value)} disabled={reading} />
      </label>
      <div className="form-import__bar">
        <AiCreditLine eventId={eventId} />
        <AiButton
          type="button"
          variant="primary"
          size={40}
          loading={reading}
          disabled={reading || (text.trim() === "" && photos.length === 0)}
          onClick={() => {
            setReading(true);
            window.setTimeout(() => onRead(IMPORTED_FORM), 600);
          }}
        >
          AI로 질문 만들기
        </AiButton>
      </div>
    </section>
  );
}

function typeWord(item: ImportedQuestion): string {
  return item.type === "PHONE" ? "전화번호" : TYPE_LABELS[item.type];
}

export function ImportResult({
  form,
  off,
  onOff,
  onBack,
  onPreview,
}: {
  form: ImportedForm;
  off: ReadonlySet<string>;
  onOff: (next: ReadonlySet<string>) => void;
  onBack: () => void;
  onPreview: () => void;
}) {
  const rows = importRows(form);
  return (
    <div className="form-import__result">
      <div className="form-import__head">
        <span className="form-import__count">질문</span>
        <button type="button" className="form-import__link form-import__preview-link scene-press scene-press--text" onClick={onPreview}>
          미리보기
        </button>
        <button type="button" className="form-import__link scene-press scene-press--text" onClick={onBack}>
          다시 넣기
        </button>
      </div>
      <ul className="form-import__rows" aria-label="가져온 질문">
        {rows.map((row) => {
          const [first] = row.from;
          const on = row.fixed || !off.has(row.key);
          const opener = first!.when && form.questions.find((item) => item.number === first!.when!.question);
          const old = row.use && (row.from.length > 1 || first!.label !== row.title) ? row.from.map((item) => item.label).join(" · ") : null;
          return (
            <li key={row.key}>
              <label className={`form-import__row${on ? "" : " form-import__row--off"}${opener ? " form-import__row--follow" : ""}`}>
                <input
                  type="checkbox"
                  checked={on}
                  disabled={row.fixed}
                  onChange={() => {
                    const next = new Set(off);
                    if (on) next.add(row.key);
                    else next.delete(row.key);
                    onOff(next);
                  }}
                />
                <span className="form-import__words">
                  <span className="form-import__title">
                    {opener ? <span className="registration-setup__answer">{first!.when!.answer}</span> : null}
                    {row.title}
                  </span>
                  {old ? <span className="form-import__sub">{old}</span> : null}
                  {!row.use && first!.options.length > 0 ? <span className="form-import__sub">{first!.options.join(", ")}</span> : null}
                </span>
                <span className="registration-setup__chip">{row.use ? "기본 질문" : typeWord(first!)}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
