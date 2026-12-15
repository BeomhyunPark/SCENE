import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { KakaoButton } from "./KakaoButton";
import "./ParticipantEntryMenu.css";

/** Same 31 letters and digits as the server's EntryCode (DEC-096 §3). */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const LENGTH = 6;

/**
 * A pasted address keeps only its code after `/e/`; anything else drops letters the code cannot
 * hold, so "ab-c12" becomes "ABC2" and the field never shows what the server would reject.
 */
function cleanEntryCode(typed: string): string {
  const fromAddress = /\/e\/([^/?#\s]+)/i.exec(typed)?.[1] ?? typed;
  return [...fromAddress.toUpperCase()].filter((char) => ALPHABET.includes(char)).join("").slice(0, LENGTH);
}

/** The event's six-character code opens `/e/{code}`. */
export function EventCodeForm({ autoFocus = false, id }: { autoFocus?: boolean; id?: string }) {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const ready = code.length === LENGTH;

  useEffect(() => {
    if (autoFocus) field.current?.focus();
  }, [autoFocus]);

  function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) navigate(`/e/${code}`);
  }

  return (
    <form id={id} className="participant-entry__row" onSubmit={enter} aria-label="행사 코드로 들어가기">
      <input
        ref={field}
        className="participant-entry__input"
        aria-label="행사 코드"
        placeholder="6자리 행사 코드"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={code}
        onChange={(event) => setCode(cleanEntryCode(event.target.value))}
      />
      <button type="submit" className="participant-entry__enter" disabled={!ready}>
        들어가기
      </button>
    </form>
  );
}

/**
 * The landing header's way in for participants (#1191): 참여자 opens a small panel with Kakao, which
 * finds the events this Kakao account applied to without any code (#1240), and the event's code.
 * Escape or a click outside closes it.
 */
export function ParticipantEntryMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div className="participant-entry" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="participant-entry__trigger"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        참여자
      </button>
      {open ? (
        <div id={panelId} className="participant-entry__panel" role="group" aria-label="참여자 들어가기">
          <KakaoButton label="카카오로 들어가기" mockTarget="/participate?kakao=pick" />
          <EventCodeForm autoFocus />
        </div>
      ) : null}
    </div>
  );
}
