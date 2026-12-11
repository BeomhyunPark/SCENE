import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { deleteParticipantPushSubscription, getParticipantPush } from "../../api/participantPush";
import { queryKeys } from "../../api/queryKeys";
import { pushState, turnPushOff, turnPushOn, type PushState } from "../../pwa/participantPush";
import { Switch } from "../Switch";
import { sentenceLines } from "../sentenceLines";

/**
 * "알림 받기" on this phone (D7 #582, DEC-098), at the top of 알림함. One switch; a line only when
 * the browser blocks notifications or turning on failed. Shown only when the server has push on and
 * this phone can take it (a home-screen app on iOS, the participant worker in place). Permission is
 * asked when the participant turns it on, never on arrival.
 */
export function PushSwitch() {
  const info = useQuery({
    queryKey: queryKeys.participantPush(),
    queryFn: ({ signal }) => getParticipantPush(signal),
    staleTime: Infinity,
    retry: false,
  });
  const [state, setState] = useState<PushState | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void pushState().then((value) => {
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
        setState(await turnPushOn(publicKey));
      } else {
        const endpoint = await turnPushOff();
        setState("off");
        if (endpoint) await deleteParticipantPushSubscription(endpoint).catch(() => undefined);
      }
    } catch {
      setFailed(true);
      setState(await pushState());
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="participant-inbox__push">
      <Switch label="알림 받기" aria-label="알림 받기" checked={state === "on"} pending={pending} disabled={state === "blocked"} onChange={(next) => void change(next)} />
      {state === "blocked" ? <p className="participant-inbox__push-note">브라우저 설정에서 이 사이트의 알림을 허용해 주세요.</p> : null}
      {failed ? <p className="participant-inbox__push-note">{sentenceLines("알림을 켜지 못했어요. 잠시 후 다시 시도해 주세요.")}</p> : null}
    </div>
  );
}
