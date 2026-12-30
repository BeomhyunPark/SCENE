import type { CSSProperties } from "react";
import "./BigScreen.css";

/** What the hall sees (DEC-186): the name of the 집회 and its time, nothing else. */
export type BigScreenState = { title: string; /** "19:30". */ start: string; end: string | null; leftMs: number };

/** The light starts to rise this long before the start. */
const NEAR_MS = 30 * 60_000;

/** "12:34", or "1:02:34" from an hour up. Rounded up, so 0:00 is the start itself. */
export function countText(leftMs: number): string {
  const seconds = Math.max(0, Math.ceil(leftMs / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}

/** Before the start the time left; from the start on, the name and the hours. */
export function BigScreenView({ title, start, end, leftMs }: BigScreenState) {
  const near = Math.min(1, Math.max(0, 1 - leftMs / NEAR_MS));
  return (
    <main className={`big-screen${leftMs > 0 ? "" : " big-screen--started"}`} data-theme="dark" style={{ "--near": near } as CSSProperties}>
      <h1 className="big-screen__title">{title}</h1>
      {leftMs > 0 ? (
        <p className="big-screen__count" role="timer">
          {countText(leftMs)}
        </p>
      ) : null}
      <p className="big-screen__when">{leftMs > 0 ? `${start} 시작` : [start, end].filter(Boolean).join("–")}</p>
    </main>
  );
}
