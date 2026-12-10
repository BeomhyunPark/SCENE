import { useEffect, useState } from "react";
import { lastActiveLabel } from "./lastActiveLabel";
import "./LastActive.css";

/** Current time, moved on once a minute so n분 전 keeps up on an open screen. */
function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** One caption on an operator or member row: a green dot with 접속 중, or the time since. */
export function LastActive({ at }: { at: string | null | undefined }) {
  const now = useMinuteNow();
  const { online, text } = lastActiveLabel(at, now);
  return (
    <span className={online ? "last-active last-active--online" : "last-active"}>
      {online ? <span className="last-active__dot" aria-hidden="true" /> : null}
      {text}
    </span>
  );
}
