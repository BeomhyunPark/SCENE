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

/** 알림 설정 (#1212): this operator's own switches for kinds of notification in this event. */
export function NotificationSettings({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const key = queryKeys.notificationSettings(eventId);
  const settings = useQuery({ queryKey: key, queryFn: ({ signal }) => getNotificationSettings(eventId, signal) });
  const change = useMutation({
    mutationFn: ({ topic, on }: { topic: NotificationTopic; on: boolean }) => setNotificationTopic(eventId, topic, on),
    onSuccess: (off) => queryClient.setQueryData(key, off),
  });
  // 전체: every topic that is not already where the switch goes, one after another.
  const all = useMutation({
    mutationFn: async (on: boolean) => {
      let off = settings.data ?? [];
      for (const { topic } of NOTIFICATION_TOPICS) {
        if (off.includes(topic) === on) off = await setNotificationTopic(eventId, topic, on);
      }
      return off;
    },
    onSuccess: (off) => queryClient.setQueryData(key, off),
    onError: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
  const busy = change.isPending || all.isPending;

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
            <span id="notification-topic-all">전체</span>
            <Switch
              aria-labelledby="notification-topic-all"
              checked={settings.data.length === 0}
              pending={all.isPending}
              disabled={change.isPending}
              onChange={(on) => all.mutate(on)}
            />
          </li>
          {NOTIFICATION_TOPICS.map(({ topic, label }) => (
            <li key={topic} className="event-notifications__topic">
              <span id={`notification-topic-${topic}`}>{label}</span>
              <Switch
                aria-labelledby={`notification-topic-${topic}`}
                checked={!settings.data.includes(topic)}
                pending={change.isPending && change.variables?.topic === topic}
                disabled={all.isPending || (busy && change.variables?.topic !== topic)}
                onChange={(on) => change.mutate({ topic, on })}
              />
            </li>
          ))}
        </ul>
      )}
      {change.isError || all.isError ? (
        <p className="event-notifications__error" role="alert">
          바꾸지 못했어요. 다시 시도해 주세요.
        </p>
      ) : null}
    </section>
  );
}
