import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getOperatorPush } from "../api/operatorPush";
import { queryKeys } from "../api/queryKeys";
import { operatorPushState, turnOperatorPushOff, turnOperatorPushOn, type OperatorPushState } from "../pwa/operatorPush";

/**
 * 이 기기에서 알림 받기 (#1214, moved to the account menu): web push on this browser for the signed-in
 * account, whatever event it is in or with none at all. Which kinds arrive is still chosen per event
 * in 알림 설정. Shown only when the server has push on and the browser can take it; the browser asks
 * for permission when it is turned on.
 */
export function OperatorPushMenuItem() {
  const info = useQuery({ queryKey: queryKeys.operatorPush(), queryFn: ({ signal }) => getOperatorPush(signal), staleTime: Infinity, retry: false });
  const [state, setState] = useState<OperatorPushState | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void operatorPushState().then((value) => {
      if (live) setState(value);
    });
    return () => {
      live = false;
    };
  }, []);

  const publicKey = info.data?.available ? info.data.publicKey : null;
  if (!publicKey || state === null || state === "unsupported") return null;

  async function change(next: boolean) {
    if (!publicKey) return;
    setFailed(false);
    setPending(true);
    try {
      if (next) {
        setState(await turnOperatorPushOn(publicKey));
      } else {
        await turnOperatorPushOff();
        setState("off");
      }
    } catch {
      setFailed(true);
      setState(await operatorPushState());
    } finally {
      setPending(false);
    }
  }

  const on = state === "on";
  const note = state === "blocked" ? "브라우저에서 막혀 있어요" : failed ? "켜지 못했어요" : null;
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={on}
      aria-busy={pending || undefined}
      tabIndex={-1}
      className="operator-account__item scene-press scene-press--row scene-press--inset"
      disabled={pending || state === "blocked"}
      onClick={() => void change(!on)}
    >
      <span className="operator-account__item-text">
        <span className="operator-account__item-name">이 기기에서 알림 받기</span>
        {note ? <span className="operator-account__item-note">{note}</span> : null}
      </span>
      <span className={`scene-switch scene-switch--s operator-account__switch${on ? " scene-switch--on" : ""}`} aria-hidden="true">
        <span className="scene-switch__track">
          <span className="scene-switch__thumb" />
        </span>
      </span>
    </button>
  );
}
