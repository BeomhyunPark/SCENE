import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { isApiError } from "../api/errors";
import { draftFromReference, suggestDrafts, type AiPhoto, type NameTagDraft } from "../api/nameTagTemplate";
import { AiButton } from "../components/AiButton";
import { AiCreditLine } from "../components/AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "../components/aiCredits";
import { Button } from "../components/Button";
import { NameTagCard } from "./NameTagCard";
import { readPhotoForAi } from "./imageFile";
import type { TagValues, Template } from "./template";
import type { TimetableData } from "./timetableLayout";
import "./NameTagAiTools.css";

/**
 * AI 명찰 (#990, DEC-119 Follow-up §6). Two buttons with the shared AI look (#902) and the credit line (#857):
 * "AI로 레퍼런스 따라 만들기" reads photos of an existing tag; "AI로 명찰 만들기" proposes layouts from the event's words.
 * A draft opens in the editor (undoable) and is not saved until 저장. Participant data never goes into a request.
 * Without a server key both buttons are disabled with one line.
 */
export function NameTagAiTools({
  eventId,
  available,
  card,
  values,
  timetable,
  onDraft,
}: {
  eventId: string;
  available: boolean;
  card: Template["card"];
  values: TagValues;
  timetable: TimetableData;
  onDraft: (template: Template) => void;
}) {
  const [open, setOpen] = useState<"reference" | "suggest" | null>(null);
  return (
    <>
      <AiButton type="button" variant="secondary" size={40} disabled={!available} onClick={() => setOpen("reference")}>
        AI로 레퍼런스 따라 만들기
      </AiButton>
      <AiButton type="button" variant="secondary" size={40} disabled={!available} onClick={() => setOpen("suggest")}>
        AI로 명찰 만들기
      </AiButton>
      {available ? <AiCreditLine eventId={eventId} /> : <p className="nta__off">지금은 AI를 쓸 수 없어요.</p>}
      {open === "reference" ? (
        <ReferenceDialog
          eventId={eventId}
          card={card}
          onClose={() => setOpen(null)}
          onDraft={(template) => {
            setOpen(null);
            onDraft(template);
          }}
        />
      ) : null}
      {open === "suggest" ? (
        <SuggestDialog
          eventId={eventId}
          card={card}
          values={values}
          timetable={timetable}
          onClose={() => setOpen(null)}
          onDraft={(template) => {
            setOpen(null);
            onDraft(template);
          }}
        />
      ) : null}
    </>
  );
}

function failureText(error: unknown): string {
  if (isApiError(error, "AI_CREDITS_EXHAUSTED")) return AI_CREDITS_EXHAUSTED_TEXT;
  if (isApiError(error, "AI_DAILY_LIMIT")) return "오늘은 더 만들 수 없어요.";
  return "초안을 만들지 못했어요.";
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  // On document.body: the tools column is sticky, which would trap the backdrop under the card.
  return createPortal(
    <div className="nta__backdrop" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="nta__dialog" role="dialog" aria-modal="true" aria-label={title} onKeyDown={(event) => event.key === "Escape" && onClose()}>
        <h2 className="nta__title">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}


function PhotoPick({ label, photo, onPick }: { label: string; photo: { url: string } | null; onPick: (file: File) => void }) {
  return (
    <label className="nta__photo">
      <span>{label}</span>
      {photo ? <img data-photo src={photo.url} alt="" /> : <span className="nta__photo-empty">사진 고르기</span>}
      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => event.target.files?.[0] && onPick(event.target.files[0])} />
    </label>
  );
}

function ReferenceDialog({ eventId, card, onClose, onDraft }: { eventId: string; card: Template["card"]; onClose: () => void; onDraft: (t: Template) => void }) {
  const [front, setFront] = useState<{ url: string; photo: AiPhoto } | null>(null);
  const [back, setBack] = useState<{ url: string; photo: AiPhoto } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = useRefreshAiCredits(eventId);
  const pick = (set: typeof setFront) => (file: File) =>
    void readPhotoForAi(file)
      .then((photo) => set({ url: `data:${photo.mediaType};base64,${photo.data}`, photo }))
      .catch(() => setError("PNG·JPG·WebP 사진을 골라 주세요."));
  const run = async () => {
    if (!front) return;
    setBusy(true);
    setError(null);
    try {
      const drafts = await draftFromReference(eventId, back ? [front.photo, back.photo] : [front.photo], card);
      if (drafts[0]) onDraft(drafts[0].template);
      else setError("초안을 만들지 못했어요.");
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      setBusy(false);
      refresh();
    }
  };
  return (
    <Dialog title="AI로 레퍼런스 따라 만들기" onClose={onClose}>
      <div className="nta__photos">
        <PhotoPick label="앞면" photo={front} onPick={pick(setFront)} />
        <PhotoPick label="뒷면(선택)" photo={back} onPick={pick(setBack)} />
      </div>
      <p className="nta__hint">이름, 연락처 등 개인정보는 가리고 올려 주세요.</p>
      {error ? (
        <p className="nta__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="nta__actions">
        <Button type="button" variant="tertiary" size={40} onClick={onClose}>
          닫기
        </Button>
        <AiButton type="button" variant="primary" size={40} loading={busy} disabled={!front || busy} onClick={() => void run()}>
          AI로 초안 만들기
        </AiButton>
      </div>
    </Dialog>
  );
}

function SuggestDialog({
  eventId,
  card,
  values,
  timetable,
  onClose,
  onDraft,
}: {
  eventId: string;
  card: Template["card"];
  values: TagValues;
  timetable: TimetableData;
  onClose: () => void;
  onDraft: (t: Template) => void;
}) {
  const [theme, setTheme] = useState("");
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<NameTagDraft[] | null>(null);
  const refresh = useRefreshAiCredits(eventId);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setDrafts(await suggestDrafts(eventId, { theme: theme.trim(), phrase: phrase.trim() }, card));
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      setBusy(false);
      refresh();
    }
  };
  return (
    <Dialog title="AI로 명찰 만들기" onClose={onClose}>
      {drafts ? (
        <div className="nta__drafts">
          {drafts.map((draft, index) => (
            <button key={index} type="button" className="nta__draft" onClick={() => onDraft(draft.template)}>
              <span className="nta__thumb" style={{ width: `${draft.template.card.widthMm * 0.36}mm`, height: `${draft.template.card.heightMm * 0.36}mm` }}>
                <span style={{ transform: "scale(0.36)", transformOrigin: "0 0", display: "block" }}>
                  <NameTagCard template={draft.template} side={draft.template.front} values={values} timetable={timetable} editing />
                </span>
              </span>
              <span>{draft.name || `초안 ${index + 1}`}</span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <label className="nta__field">
            <span>테마(선택)</span>
            <input value={theme} maxLength={40} onChange={(event) => setTheme(event.target.value)} placeholder="TOGETHER" />
          </label>
          <label className="nta__field">
            <span>문구(선택)</span>
            <input value={phrase} maxLength={120} onChange={(event) => setPhrase(event.target.value)} />
          </label>
        </>
      )}
      {error ? (
        <p className="nta__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="nta__actions">
        <Button type="button" variant="tertiary" size={40} onClick={onClose}>
          닫기
        </Button>
        {drafts ? null : (
          <AiButton type="button" variant="primary" size={40} loading={busy} disabled={busy} onClick={() => void run()}>
            AI로 초안 만들기
          </AiButton>
        )}
      </div>
    </Dialog>
  );
}
