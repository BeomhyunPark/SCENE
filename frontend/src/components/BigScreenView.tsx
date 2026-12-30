import type { CSSProperties } from "react";
import "./BigScreen.css";

/** What the hall sees (DEC-186): only names, times and places the participants already have. */
export type BigScreenState =
  | { kind: "countdown"; title: string; clock: string; leftMs: number }
  | { kind: "now"; item: string; title: string; next: string | null; left?: string }
  | { kind: "next"; title: string; when: string; place: string | null }
  | { kind: "empty" };

/** The light starts to rise this long before the start. */
const NEAR_MS = 30 * 60_000;
const LONG_TITLE = 8;

/** "12:34", or "1:02:34" from an hour up. Rounded up, so 0:00 is the start itself. */
export function countText(leftMs: number): string {
  const seconds = Math.max(0, Math.ceil(leftMs / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}

export function BigScreenView({ eventName, clock, state }: { eventName: string; clock: string; state: BigScreenState }) {
  const near = state.kind === "countdown" ? Math.min(1, Math.max(0, 1 - state.leftMs / NEAR_MS)) : 0;
  const big = (title: string) => `big-screen__now${title.length > LONG_TITLE ? " big-screen__now--long" : ""}`;
  return (
    <div className="big-screen" data-theme="dark" style={{ "--near": near } as CSSProperties}>
      <header className="big-screen__top">
        <span>{state.kind === "now" ? state.item : state.kind === "empty" ? "" : eventName}</span>
        <span>{clock}</span>
      </header>
      <main className="big-screen__main">
        {state.kind === "countdown" ? (
          <>
            <h1 className="big-screen__title">{state.title}</h1>
            <p className="big-screen__count" role="timer">
              {countText(state.leftMs)}
            </p>
            <p className="big-screen__when">{state.clock} 시작</p>
          </>
        ) : state.kind === "now" ? (
          <>
            <h1 className={big(state.title)}>{state.title}</h1>
            {state.left ? <p className="big-screen__when">{state.left}</p> : null}
          </>
        ) : state.kind === "next" ? (
          <>
            <p className="big-screen__label">다음 일정</p>
            <h1 className={big(state.title)}>{state.title}</h1>
            <p className="big-screen__facts">
              <span>{state.when}</span>
              {state.place ? <span>{state.place}</span> : null}
            </p>
          </>
        ) : (
          <h1 className={big(eventName)}>{eventName}</h1>
        )}
      </main>
      <footer className="big-screen__foot">
        {state.kind === "now" && state.next ? (
          <>
            다음<strong>{state.next}</strong>
          </>
        ) : null}
      </footer>
    </div>
  );
}
