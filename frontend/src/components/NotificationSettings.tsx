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
import type { EventFeature } from "../api/eventFeatures";
import "./EventNotifications.css";

/**
 * 알림 설정 (#1212): this operator's own switches for kinds of notification in this event. 전체 is
 * saved on its own: off, nothing arrives and the others stay as they were, greyed out. Getting them on
 * this device is 이 기기에서 알림 받기 above them in 설정 (#1461), not a setting of the event.
 */
export function NotificationSettings({ eventId, features }: { eventId: string; features?: ReadonlySet<EventFeature> }) {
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
          {NOTIFICATION_TOPICS.filter((entry) => !("feature" in entry) || (features?.has(entry.feature) ?? false)).map(({ topic, label }) => {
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
