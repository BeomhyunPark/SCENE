import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router";
import { GOOGLE_SIGN_IN_PATH, startGoogleSignIn } from "../api/googleSignIn";
import { IDLE_MS, lastActivity, noteActivity, onLocked } from "../api/operatorActivity";
import { queryKeys } from "../api/queryKeys";
import { getMe, pingOperatorActivity as ping, type OperatorSession } from "../api/session";
import { Button } from "./Button";
import { LockIcon } from "./Icon";
import "./OperatorIdleGate.css";

/** At most one "still here" to the server per this long, while someone types or taps. */
const PING_MS = 5 * 60_000;
const CHECK_MS = 30_000;
const POLL_MS = 1500;
const INPUTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

/**
 * Covers the operator screen after an hour without use (#1406). The screen stays mounted under the
 * cover, so what was being typed is there after the operator signs in with Google again. The
 * sign-in happens in a small window so this page does not leave; a browser that blocks it goes to
 * Google in this page instead. Push alerts are untouched.
 */
export function OperatorIdleGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const [locked, setLocked] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const lockedRef = useRef(false);
  const lastPing = useRef(0);

  useEffect(() => {
    lockedRef.current = locked;
  }, [locked]);

  useEffect(() => {
    const lock = () => setLocked(true);
    const check = () => {
      if (Date.now() - lastActivity() >= IDLE_MS) lock();
    };
    const input = () => {
      if (lockedRef.current) return;
      const now = Date.now();
      if (now - lastActivity() >= IDLE_MS) {
        lock();
        return;
      }
      noteActivity(now);
      if (now - lastPing.current >= PING_MS) {
        lastPing.current = now;
        ping().catch(() => undefined);
      }
    };
    for (const type of INPUTS) window.addEventListener(type, input, { capture: true, passive: true });
    const timer = window.setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", check);
    const stop = onLocked(lock);
    return () => {
      for (const type of INPUTS) window.removeEventListener(type, input, { capture: true });
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      stop();
    };
  }, []);

  async function opened() {
    const before = queryClient.getQueryData<OperatorSession>(queryKeys.me)?.userId;
    const now = Date.now();
    noteActivity(now);
    lastPing.current = now;
    const me = await getMe().catch(() => null);
    if (me && before && me.userId !== before) {
      window.location.reload();
      return;
    }
    setWaiting(false);
    setLocked(false);
    void queryClient.invalidateQueries();
  }

  async function signInAgain() {
    if (import.meta.env.VITE_API_MOCK === "1") {
      const { mockGoogleSignIn } = await import("../mocks/mockGoogleSignIn");
      await mockGoogleSignIn();
      await opened();
      return;
    }
    const popup = window.open(GOOGLE_SIGN_IN_PATH, "scene-sign-in", "popup,width=480,height=640");
    if (!popup) {
      startGoogleSignIn(`${location.pathname}${location.search}`);
      return;
    }
    setWaiting(true);
    const timer = window.setInterval(() => {
      ping().then(
        () => {
          window.clearInterval(timer);
          popup.close();
          void opened();
        },
        () => {
          if (popup.closed) {
            window.clearInterval(timer);
            setWaiting(false);
          }
        },
      );
    }, POLL_MS);
  }

  return (
    <>
      <div className="idle-gate__screen" inert={locked} aria-hidden={locked || undefined}>
        {children}
      </div>
      {locked ? (
        <div className="idle-gate" role="dialog" aria-modal="true" aria-labelledby="idle-gate-title">
          <div className="idle-gate__card">
            <span className="idle-gate__mark" aria-hidden="true">
              <LockIcon />
            </span>
            <h1 id="idle-gate-title" className="idle-gate__title">
              잠겼어요
            </h1>
            <p className="idle-gate__body">1시간 동안 쓰지 않아 잠갔어요.</p>
            <Button type="button" variant="primary" size={48} block loading={waiting} onClick={() => void signInAgain()}>
              Google로 다시 로그인
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
