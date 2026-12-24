import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../api/queryKeys";
import { getWatchActivity, type WatchStep } from "../api/watch";
import { stepLabel } from "./watchLabels";

const MINUTE = 60_000;
const dayFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
const timeFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** What one organization did, in order (#1392). A long gap on one day is written out: that is where it got lost. */
export function WatchActivity({ spaceId, watchKey }: { spaceId: string; watchKey: string }) {
  const activity = useQuery({
    queryKey: queryKeys.watchActivity(watchKey, spaceId),
    queryFn: ({ signal }) => getWatchActivity(watchKey, spaceId, signal),
  });
  if (activity.isPending) return <p className="watch__facts watch__activity">불러오는 중</p>;
  if (activity.isError) return <p className="watch__facts watch__activity">불러오지 못했어요.</p>;
  if (activity.data.length === 0) return <p className="watch__facts watch__activity">남은 기록이 없어요.</p>;
  return (
    <ol className="watch__activity">
      {activity.data.map((step, index) => (
        <Step key={index} step={step} before={activity.data[index - 1]} />
      ))}
    </ol>
  );
}

function Step({ step, before }: { step: WatchStep; before: WatchStep | undefined }) {
  const at = new Date(step.at);
  const day = dayFormat.format(at);
  const sameDay = before !== undefined && dayFormat.format(new Date(before.at)) === day;
  const gap = sameDay ? Math.floor((at.getTime() - Date.parse(before.at)) / MINUTE) : 0;
  return (
    <li className={step.kind === "ERROR" ? "watch__did watch__did--error" : "watch__did"}>
      {sameDay ? null : <span className="watch__did-day">{day}</span>}
      {gap >= 10 ? <span className="watch__did-gap">{gapLabel(gap)} 뒤</span> : null}
      <time className="watch__did-time" dateTime={step.at}>
        {timeFormat.format(at)}
      </time>
      <span className="watch__did-what">
        {stepLabel(step)}
        {step.eventName ? <span className="watch__did-event"> {step.eventName}</span> : null}
      </span>
    </li>
  );
}

function gapLabel(minutes: number): string {
  if (minutes < 60) return `${minutes}분`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)}시간${rest ? ` ${rest}분` : ""}`;
}
