import { useEffect, useRef, useState } from "react";
import { isApiError } from "../../api/errors";
import { FORM_NOTICE_MAX, formNoticeLength, putCompletionNotice, putStartNotice, type FormDetail } from "../../api/forms";
import { Button } from "../Button";
import { sentenceLines } from "../sentenceLines";

export type FormNoticeKind = "start" | "completion";

const NOTICES = {
  start: {
    title: "시작 안내",
    lead: "신청하기 전에 보여요.",
    placeholder: "예) 신청은 1월 10일까지 받아요.\n참가비: 3만원\n문의: 010-0000-0000",
    read: (form: FormDetail) => form.startNotice ?? "",
    put: putStartNotice,
  },
  completion: {
    title: "완료 안내",
    // Right under the preview's "신청을 마친 화면", which already says when it shows.
    lead: null,
    placeholder: "예) 참가비 3만원은 12월 31일까지 보내 주세요.\n신한 110-000-000000 (예금주 홍길동)\n문의: 010-0000-0000",
    read: (form: FormDetail) => form.completionNotice ?? "",
    put: putCompletionNotice,
  },
};

/**
 * Operator editor for the start notice (#1374) or the completion notice (#406). `FORM_WRITE` only;
 * submitted applications do not lock it. The draft is lifted so the preview can show it before it
 * is saved. It sits where participants read it, above or below the preview, and comes into view
 * each time its button is pressed (`opened` counts the presses).
 */
export function FormNoticeEditor({
  kind,
  opened,
  eventId,
  form,
  canWrite,
  draft,
  onDraft,
  onSaved,
}: {
  kind: FormNoticeKind;
  opened: number;
  eventId: string;
  form: FormDetail;
  canWrite: boolean;
  draft: string;
  onDraft: (next: string) => void;
  onSaved: (detail: FormDetail) => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const { title, lead, placeholder, read, put } = NOTICES[kind];
  const saved = read(form);
  const boxRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    box.querySelector("textarea")?.focus({ preventScroll: true });
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    box.scrollIntoView?.({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [opened]);
  // The preview above the completion editor grows with the text and would push 안내 저장 out of view.
  useEffect(() => {
    if (kind === "completion" && draft !== saved) boxRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [kind, draft, saved]);
  const length = formNoticeLength(draft);
  const tooLong = length > FORM_NOTICE_MAX;
  const unchanged = draft.replace(/\r\n?/g, "\n").trim() === saved;

  async function save() {
    setPending(true);
    setMessage("");
    try {
      const detail = await put(eventId, form.formId, draft.trim() === "" ? null : draft);
      onSaved(detail);
      onDraft(read(detail));
      setFailed(false);
      setMessage(read(detail) ? "저장했어요." : "안내를 비웠어요.");
    } catch (caught) {
      setFailed(true);
      setMessage(failureCopy(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="registration-setup__inert form-notice-editor" aria-label={`${title} 쓰기`} ref={boxRef}>
      {lead ? <p>{lead}</p> : null}
      {canWrite ? (
        <>
          <textarea
            aria-label={`${title} 문구`}
            rows={6}
            value={draft}
            placeholder={placeholder}
            onChange={(event) => {
              onDraft(event.target.value);
              setMessage("");
            }}
          />
          <div className="registration-setup__row form-notice-editor__footer">
            <small className={tooLong ? "form-notice-editor__count is-over" : "form-notice-editor__count"}>
              {length}/{FORM_NOTICE_MAX}자
            </small>
            <Button
              type="button"
              variant="primary"
              size={40}
              loading={pending}
              disabled={unchanged || tooLong}
              onClick={() => void save()}
            >
              안내 저장
            </Button>
          </div>
          {tooLong ? (
            <p className="form-notice-editor__error" role="alert">
              {FORM_NOTICE_MAX}자까지 쓸 수 있어요.
            </p>
          ) : null}
          {message ? (
            <p className={failed ? "form-notice-editor__error" : undefined} role={failed ? "alert" : "status"}>
              {sentenceLines(message)}
            </p>
          ) : null}
        </>
      ) : (
        <p className="form-notice-editor__readonly">{saved || "아직 안내가 없어요."}</p>
      )}
    </section>
  );
}

function failureCopy(caught: unknown): string {
  if (isApiError(caught, "FORBIDDEN")) return "신청서를 바꿀 권한이 없어요.";
  if (isApiError(caught, "VALIDATION_FAILED")) return `안내는 ${FORM_NOTICE_MAX}자까지 쓸 수 있어요.`;
  if (isApiError(caught) && caught.status === 404) return "신청서를 찾을 수 없어요.";
  return "저장하지 못했어요. 다시 시도해 주세요.";
}
