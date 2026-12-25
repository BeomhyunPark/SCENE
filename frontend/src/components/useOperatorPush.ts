import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getOperatorPush } from "../api/operatorPush";
import { queryKeys } from "../api/queryKeys";
import { operatorPushState, turnOperatorPushOff, turnOperatorPushOn, type OperatorPushState } from "../pwa/operatorPush";

/**
 * 이 기기에서 알림 받기 (#1214): web push on this browser for the signed-in account, whatever event it
 * is in. Which kinds arrive is chosen per event (행사별 알림). Null while unknown, when the server has
 * push off or the browser cannot take it; the browser asks for permission when it is turned on.
 */
export function useOperatorPush(): { on: boolean; pending: boolean; blocked: boolean; note: string | null; change: (next: boolean) => Promise<void> } | null {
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

  const blocked = state === "blocked";
  return { on: state === "on", pending, blocked, note: blocked ? "브라우저에서 막혀 있어요" : failed ? "켜지 못했어요" : null, change };
}
