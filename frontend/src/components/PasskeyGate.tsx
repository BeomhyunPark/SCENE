import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { isApiError } from "../api/errors";
import { PASSKEY_REQUIRED_EVENT, lastInputAt, noteInput, watchOperatorInput } from "../api/operatorInput";
import { confirmPasskey, getPasskeys, passkeysWork, registerPasskey, type PasskeyStatus } from "../api/passkeys";
import { queryKeys } from "../api/queryKeys";
import { logout } from "../api/session";
import { Button } from "./Button";
import "./PasskeyGate.css";

const CHECK_MS = 15_000;
const HELP_EMAIL = "ste85170@gmail.com";

/**
 * 운영자 패스키와 30분 잠금 (#1406, 안전성 확보조치 기준 제6조 ②·④). A new session registers or uses a
 * passkey before any operator screen. Thirty minutes without a touch covers the screen, keeping what
 * is under it, until the passkey is used again. The server locks the same way, so a request made
 * while locked answers PASSKEY_REQUIRED and brings this screen up.
 */
export function PasskeyGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: queryKeys.passkeys, queryFn: ({ signal }) => getPasskeys(signal) });
  const [idleLocked, setIdleLocked] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => watchOperatorInput(), []);

  useEffect(() => {
    const refetch = () => void queryClient.invalidateQueries({ queryKey: queryKeys.passkeys });
    window.addEventListener(PASSKEY_REQUIRED_EVENT, refetch);
    return () => window.removeEventListener(PASSKEY_REQUIRED_EVENT, refetch);
  }, [queryClient]);

  const data = status.data;
  const watching = data?.required === true && data.state === "OK";
  const idleMs = (data?.idleMinutes ?? 30) * 60_000;
  useEffect(() => {
    if (!watching) return;
    const timer = window.setInterval(() => {
      if (Date.now() - lastInputAt() >= idleMs) setIdleLocked(true);
    }, CHECK_MS);
    return () => window.clearInterval(timer);
  }, [watching, idleMs]);

  const locked = data !== undefined && (data.state !== "OK" || idleLocked);
  // Once open in this page, a later lock covers the screen instead of replacing it.
  if (data && !locked && !opened) setOpened(true);

  const covered = data !== undefined && locked && opened;
  if (data !== undefined && locked && !opened) {
    // The first opening shows only the lock: nothing has been seen yet.
    return <div className="passkey-gate">{lockFor(data)}</div>;
  }
  // Until the state arrives, and on an older server or a failure, the screens show as before; the
  // server refuses their operator requests while locked either way. A later lock covers the screen
  // in the same place in the tree, so what was typed under it stays.
  return (
    <>
      <div className="passkey-gate__screen" aria-hidden={covered || undefined} inert={covered || undefined}>
        {children}
      </div>
      {covered && data ? <div className="passkey-gate passkey-gate--cover">{lockFor(data)}</div> : null}
    </>
  );

  function lockFor(current: PasskeyStatus) {
    const unlocked = (next: PasskeyStatus) => {
      noteInput();
      setIdleLocked(false);
      queryClient.setQueryData(queryKeys.passkeys, next);
      void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[1] !== "passkeys" });
    };
    return <PasskeyLock state={current.state === "SETUP" ? "SETUP" : "CONFIRM"} onUnlocked={unlocked} />;
  }
}

function PasskeyLock({ state, onUnlocked }: { state: "SETUP" | "CONFIRM"; onUnlocked: (next: PasskeyStatus) => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [help, setHelp] = useState(false);
  const works = passkeysWork();

  async function go() {
    setBusy(true);
    setFailed(false);
    try {
      onUnlocked(state === "SETUP" ? await registerPasskey() : await confirmPasskey());
    } catch (caught) {
      setFailed(true);
      if (isApiError(caught, "PASSKEY_REQUIRED")) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.passkeys });
      }
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    try {
      await logout();
    } finally {
      queryClient.clear();
      navigate("/login", { replace: true });
    }
  }

  return (
    <section className="passkey-lock" aria-labelledby="passkey-lock-title">
      <h1 id="passkey-lock-title">{state === "SETUP" ? "패스키 등록" : "잠겨 있어요"}</h1>
      <p>
        {works
          ? state === "SETUP"
            ? "이 기기의 지문·얼굴·화면 잠금으로 로그인을 한 번 더 확인해요."
            : "패스키로 잠금을 풀어 주세요."
          : "이 브라우저에서는 패스키를 쓸 수 없어요. Chrome이나 Safari로 열어 주세요."}
      </p>
      {failed ? <p role="alert">확인하지 못했어요. 다시 시도해 주세요.</p> : null}
      <div className="passkey-lock__actions">
        {works ? (
          <Button type="button" variant="primary" size={48} block loading={busy} onClick={() => void go()}>
            {state === "SETUP" ? "패스키 등록하기" : "패스키로 잠금 풀기"}
          </Button>
        ) : null}
        <Button type="button" variant="secondary" size={48} block disabled={busy} onClick={() => void signOut()}>
          로그아웃
        </Button>
      </div>
      {state === "CONFIRM" ? (
        help ? (
          <p className="passkey-lock__help">기기를 잃어버렸다면 {HELP_EMAIL}로 알려 주세요.</p>
        ) : (
          <Button type="button" variant="tertiary" size={32} onClick={() => setHelp(true)}>
            패스키를 쓸 수 없나요?
          </Button>
        )
      ) : null}
    </section>
  );
}
