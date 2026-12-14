import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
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

/**
 * The landing header's way in for participants (#1191): 참여자 opens a small panel where the event's
 * six-character code opens `/e/{code}`. Escape or a click outside closes it.
 */
export function ParticipantEntryMenu() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const ready = code.length === LENGTH;

  useEffect(() => {
    if (!open) return;
    field.current?.focus();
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

  function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) navigate(`/e/${code}`);
  }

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
        <form id={panelId} className="participant-entry__panel" onSubmit={enter} aria-label="행사 코드로 들어가기">
          <p className="participant-entry__title">행사 코드로 들어가기</p>
          <div className="participant-entry__row">
            <input
              ref={field}
              className="participant-entry__input"
              aria-label="행사 코드"
              placeholder="6자리 코드"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={code}
              onChange={(event) => setCode(cleanEntryCode(event.target.value))}
            />
            <button type="submit" className="participant-entry__enter" disabled={!ready}>
              들어가기
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
