import { useEffect, useState } from "react";
import { IDLE_MS, lastActivity } from "../api/operatorActivity";
import { LockIcon } from "./Icon";
import "./IdleCountdown.css";

/** "59:12": time left before the operator screen locks (#1406). Any tap or typing starts it again. */
export function IdleCountdown() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((IDLE_MS - (now - lastActivity())) / 1000));
  const minutes = Math.min(59, Math.floor(left / 60));
  const seconds = left >= 3600 ? 59 : left % 60;
  const text = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return (
    <span className="idle-countdown" role="timer" aria-label={`${minutes}분 ${seconds}초 뒤 잠겨요`}>
      <LockIcon size={16} />
      <span className="idle-countdown__time">{text}</span>
    </span>
  );
}
