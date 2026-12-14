import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

/** Same 31 letters and digits as the server's EntryCode (DEC-096 §3). */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const LENGTH = 6;

/**
 * A pasted address keeps only its code after `/e/`; anything else drops letters the code cannot
 * hold, so "ab-c12" becomes "ABC2" and the field never shows what the server would reject.
 */
function cleanEntryCode(typed: string): string {
  const fromAddress = /\/e\/([^/?#\s]+)/i.exec(typed)?.[1] ?? typed;
  return [...fromAddress.toUpperCase()]
    .filter((char) => ALPHABET.includes(char))
    .join("")
    .slice(0, LENGTH);
}

/** The landing's way in for participants: the event's six-character code opens `/e/{code}` (#1191). */
export function ParticipantCodeCard() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const ready = code.length === LENGTH;

  function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) navigate(`/e/${code}`);
  }

  return (
    <form
      className="public-home__entry"
      onSubmit={enter}
      aria-labelledby="entry-title"
    >
      <p className="public-home__entry-eyebrow">참여자</p>
      <h2 id="entry-title" className="public-home__entry-title">
        행사 코드로 들어가기
      </h2>
      <div className="public-home__entry-row">
        <input
          className="public-home__entry-input"
          aria-label="행사 코드"
          placeholder="6자리 코드"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={code}
          onChange={(event) => setCode(cleanEntryCode(event.target.value))}
        />
        <button
          type="submit"
          className="public-home__entry-button"
          disabled={!ready}
        >
          들어가기
        </button>
      </div>
    </form>
  );
}
