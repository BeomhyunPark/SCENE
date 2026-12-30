import { useState } from "react";
import { isApiError } from "../../api/errors";
import { IMPORT_TEXT_MAX, readOldForm, type ImportedForm, type ImportedQuestion } from "../../api/formImport";
import { AiButton } from "../AiButton";
import { AiCreditLine } from "../AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "../aiCredits";
import { PhotoPicker } from "../PhotoPicker";
import type { PhotoPick } from "../usePhotoPicker";
import { NOTICE_KEY, rowOn, type ImportRow } from "./importedForm";
import { PHONE_LABEL, TYPE_LABELS } from "./questionDraft";
import "./FormImport.css";

/** Captures or the copied text of an old form, read once (DEC-175). Nothing is saved here. */
export function ImportPanel({
  eventId,
  text,
  onText,
  pick,
  onRead,
}: {
  eventId: string;
  text: string;
  onText: (next: string) => void;
  pick: PhotoPick;
  onRead: (form: ImportedForm) => void;
}) {
  const [reading, setReading] = useState(false);
  const [failure, setFailure] = useState("");
  const refreshCredits = useRefreshAiCredits(eventId);
  const tooLong = text.trim().length > IMPORT_TEXT_MAX;

  async function read() {
    setReading(true);
    setFailure("");
    try {
      const form = await readOldForm(eventId, text.trim(), pick.images);
      if (form.questions.length === 0) setFailure("질문을 찾지 못했어요.");
      else onRead(form);
    } catch (error) {
      setFailure(
        isApiError(error, "AI_CREDITS_EXHAUSTED")
          ? AI_CREDITS_EXHAUSTED_TEXT
          : isApiError(error, "AI_DAILY_LIMIT")
            ? "오늘은 더 만들 수 없어요."
            : "질문을 만들지 못했어요.",
      );
    } finally {
      setReading(false);
      refreshCredits();
    }
  }

  return (
    <section className="form-import__input" aria-label="쓰던 구글 폼 옮기기">
      <PhotoPicker pick={pick} disabled={reading} />
      <label className="event-schedule__field form-import__text">
        <span className="event-schedule__label">복사한 글</span>
        <textarea className="event-schedule__input event-schedule__textarea" value={text} onChange={(event) => onText(event.target.value)} disabled={reading} />
      </label>
      {tooLong ? <span className="event-schedule__field-error">{IMPORT_TEXT_MAX.toLocaleString()}자까지 넣을 수 있어요.</span> : null}
      {failure ? (
        <p className="event-groups__notice event-groups__notice--error" role="alert">
          {failure}
        </p>
      ) : null}
      <div className="form-import__bar">
        <AiCreditLine eventId={eventId} />
        <AiButton
          type="button"
          variant="primary"
          size={40}
          loading={reading}
          disabled={reading || pick.shrinking || tooLong || (text.trim() === "" && pick.photos.length === 0)}
          onClick={() => void read()}
        >
          AI로 질문 만들기
        </AiButton>
      </div>
    </section>
  );
}

function typeWord({ type }: ImportedQuestion): string {
  return type === "PHONE" ? PHONE_LABEL : type === "CONSENT" ? "동의" : TYPE_LABELS[type];
}

/** What the old form asked, when the row does not already say it. */
function oldWords(row: ImportRow): string {
  if (row.use === null) return row.from[0]!.options.join(", ");
  if (row.use === "UNIT") return row.from[0]!.options.join(", ");
  return row.from.length === 1 && row.from[0]!.label === row.title ? "" : row.from.map((item) => item.label).join(" · ");
}

/** The questions found, each to take or leave. */
export function ImportResult({
  rows,
  notice,
  off,
  onOff,
  onBack,
  onPreview,
  disabled,
}: {
  rows: readonly ImportRow[];
  notice: string;
  off: ReadonlySet<string>;
  onOff: (next: ReadonlySet<string>) => void;
  onBack: () => void;
  onPreview: () => void;
  disabled: boolean;
}) {
  return (
    <div className="form-import__result">
      <div className="form-import__head">
        <span className="form-import__count">질문</span>
        <button type="button" className="form-import__link form-import__preview-link scene-press scene-press--text" onClick={onPreview}>
          미리보기
        </button>
        <button type="button" className="form-import__link scene-press scene-press--text" disabled={disabled} onClick={onBack}>
          다시 넣기
        </button>
      </div>
      <ImportRows rows={rows} notice={notice} off={off} onOff={onOff} disabled={disabled} />
    </div>
  );
}

/** The list itself, also in 기획서로 행사 만들기 (DEC-191). */
export function ImportRows({
  rows,
  notice,
  off,
  onOff,
  disabled,
}: {
  rows: readonly ImportRow[];
  notice: string;
  off: ReadonlySet<string>;
  onOff: (next: ReadonlySet<string>) => void;
  disabled: boolean;
}) {
  function toggle(key: string) {
    const next = new Set(off);
    if (!next.delete(key)) next.add(key);
    onOff(next);
  }
  return (
    <ul className="form-import__rows" aria-label="가져온 질문">
      {notice ? (
        <Row title="시작 안내" sub={notice} on={!off.has(NOTICE_KEY)} disabled={disabled} onToggle={() => toggle(NOTICE_KEY)} oneLine />
      ) : null}
      {rows.map((row) => {
        const openerOn = !row.after || rowOn(rows.find((other) => other.key === row.after!.key)!, rows, off);
        return (
          <Row
            key={row.key}
            title={row.title}
            sub={oldWords(row)}
            answer={row.after?.answers.join(", ")}
            chip={row.use ? "기본 질문" : typeWord(row.from[0]!)}
            on={rowOn(row, rows, off)}
            disabled={disabled || row.fixed || !openerOn}
            onToggle={() => toggle(row.key)}
          />
        );
      })}
    </ul>
  );
}

function Row({
  title,
  sub,
  answer,
  chip,
  on,
  disabled,
  onToggle,
  oneLine = false,
}: {
  title: string;
  sub: string;
  answer?: string;
  chip?: string;
  on: boolean;
  disabled: boolean;
  onToggle: () => void;
  oneLine?: boolean;
}) {
  return (
    <li>
      <label className={`form-import__row${on ? "" : " form-import__row--off"}${answer ? " form-import__row--follow" : ""}`}>
        <input type="checkbox" checked={on} disabled={disabled} onChange={onToggle} />
        <span className="form-import__words">
          <span className="form-import__title">
            {answer ? <span className="form-import__answer">{answer}</span> : null}
            {title}
          </span>
          {sub ? <span className={`form-import__sub${oneLine ? " form-import__sub--line" : ""}`}>{sub}</span> : null}
        </span>
        {chip ? <span className="form-import__chip">{chip}</span> : null}
      </label>
    </li>
  );
}
