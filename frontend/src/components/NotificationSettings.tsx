import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getNotificationSettings,
  NOTIFICATION_TOPICS,
  setNotificationTopic,
  type NotificationTopic,
} from "../api/operatorNotifications";
import { queryKeys } from "../api/queryKeys";
import { RetryButton } from "./RetryButton";
import { reloadQuery } from "../api/queryClient";
import { Switch } from "./Switch";
import { useEffect, useState } from "react";
import { getOperatorPush } from "../api/operatorPush";
import { operatorPushState, turnOperatorPushOff, turnOperatorPushOn, type OperatorPushState } from "../pwa/operatorPush";

/**
 * 알림 설정 (#1212): this operator's own switches for kinds of notification in this event. 전체 is
 * saved on its own: off, nothing arrives and the others stay as they were, greyed out.
 */
export function NotificationSettings({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const key = queryKeys.notificationSettings(eventId);
  const settings = useQuery({ queryKey: key, queryFn: ({ signal }) => getNotificationSettings(eventId, signal) });
  const change = useMutation({
    mutationFn: ({ topic, on }: { topic: NotificationTopic; on: boolean }) => setNotificationTopic(eventId, topic, on),
    onSuccess: (off) => queryClient.setQueryData(key, off),
  });
  const pendingTopic = change.isPending ? change.variables?.topic : undefined;

  return (
    <section className="event-notifications__settings" aria-label="알림 설정">
      {settings.isPending ? (
        <p role="status">불러오는 중이에요.</p>
      ) : settings.isError ? (
        <div role="alert">
          <p>설정을 불러오지 못했어요.</p>
          <RetryButton onClick={() => reloadQuery(settings)}>다시 시도</RetryButton>
        </div>
      ) : (
        <ul className="event-notifications__topics">
          <OperatorPushRow />
          <li className="event-notifications__topic event-notifications__topic--all">
            <span id="notification-topic-ALL">전체</span>
            <Switch
              aria-labelledby="notification-topic-ALL"
              checked={!settings.data.includes("ALL")}
              pending={pendingTopic === "ALL"}
              disabled={change.isPending && pendingTopic !== "ALL"}
              onChange={(on) => change.mutate({ topic: "ALL", on })}
            />
          </li>
          {NOTIFICATION_TOPICS.map(({ topic, label }) => {
            const allOff = settings.data.includes("ALL");
            return (
              <li key={topic} className={`event-notifications__topic${allOff ? " event-notifications__topic--muted" : ""}`}>
                <span id={`notification-topic-${topic}`}>{label}</span>
                <Switch
                  aria-labelledby={`notification-topic-${topic}`}
                  checked={!settings.data.includes(topic)}
                  pending={pendingTopic === topic}
                  disabled={allOff || (change.isPending && pendingTopic !== topic)}
                  onChange={(on) => change.mutate({ topic, on })}
                />
              </li>
            );
          })}
        </ul>
      )}
      {change.isError ? (
        <p className="event-notifications__error" role="alert">
          바꾸지 못했어요. 다시 시도해 주세요.
        </p>
      ) : null}
    </section>
  );
}

/**
 * 이 기기에서 받기 (#1214): web push on this browser, for every event of this operator. Shown only when
 * the server has push on and the browser can take it. Permission is asked when it is turned on.
 */
function OperatorPushRow() {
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

  return (
    <li className="event-notifications__topic event-notifications__topic--device">
      <span id="notification-device">
        이 기기에서 받기
        {state === "blocked" ? <span className="event-notifications__note">브라우저가 알림을 차단하고 있어요</span> : null}
        {failed ? <span className="event-notifications__note">켜지 못했어요</span> : null}
      </span>
      <Switch
        aria-labelledby="notification-device"
        checked={state === "on"}
        pending={pending}
        disabled={state === "blocked"}
        onChange={(next) => void change(next)}
      />
    </li>
  );
}
