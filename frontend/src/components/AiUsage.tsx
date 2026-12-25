import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocation } from "react-router";
import { listAiUsage, type AiUsageItem } from "../api/aiUsage";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { BackLink } from "./BackLink";
import { LoadMoreButton } from "./LoadMoreButton";
import { OperatorShell } from "./OperatorShell";
import { RetryButton } from "./RetryButton";
import { aiLabel } from "./watchLabels";
import "./AiUsage.css";

const dayFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
const dayWithYearFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "long",
  day: "numeric",
});
const yearFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit", hour12: true });

/** The calls under their Korean date, "12월 25일"; another year keeps its year. */
function byDay(items: AiUsageItem[], now: Date): { day: string; items: AiUsageItem[] }[] {
  const days: { day: string; items: AiUsageItem[] }[] = [];
  for (const item of items) {
    const at = new Date(item.createdAt);
    const day = (yearFormat.format(at) === yearFormat.format(now) ? dayFormat : dayWithYearFormat).format(at);
    const last = days[days.length - 1];
    if (last?.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return days;
}

/** The screen that opened this one, handed over as `state.from`; only a path inside the app counts. */
function backPath(state: unknown): string {
  const from = typeof state === "object" && state !== null ? (state as { from?: unknown }).from : undefined;
  return typeof from === "string" && from.startsWith("/") && !from.startsWith("//") ? from : "/events";
}

/**
 * AI 사용 내역 (DEC-164), opened from 설정: which AI was used on which event, when, by whom and for how
 * many credits. The organization's OWNER sees everyone's, anyone else their own.
 */
export function AiUsage() {
  const { state } = useLocation();
  const { space, isPending: spacePending, isError: spaceError, ...spaces } = useCurrentSpace();
  const spaceId = space?.spaceId ?? null;
  const list = useInfiniteQuery({
    queryKey: queryKeys.aiUsage(spaceId),
    queryFn: ({ pageParam, signal }) => listAiUsage(spaceId, pageParam, signal),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    enabled: !spacePending && !spaceError,
    staleTime: 0,
  });
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const remaining = list.data?.pages[0]?.remaining ?? null;

  return (
    <OperatorShell
      title="AI 사용 내역"
      leading={<BackLink to={backPath(state)} label="이전 화면" />}
      spaceName={space?.name}
      framed
    >
      <div className="ai-usage">
        {spaceError || (list.isError && !list.data) ? (
          <div className="ai-usage__empty" role="alert">
            <p>불러오지 못했어요.</p>
            <RetryButton onClick={() => (spaceError ? void spaces.refetch() : reloadQuery(list))}>다시 시도</RetryButton>
          </div>
        ) : !list.data ? (
          <p role="status">불러오는 중이에요.</p>
        ) : (
          <>
            {remaining !== null ? (
              <p className="ai-usage__left">
                이번 달 AI 크레딧 <strong>{remaining.toLocaleString("ko-KR")}</strong> 남음
              </p>
            ) : null}
            {items.length === 0 ? (
              <p className="ai-usage__empty" role="status">
                아직 사용 내역이 없어요.
              </p>
            ) : (
              byDay(items, new Date()).map((day) => (
                <section key={day.day} aria-label={day.day}>
                  <h2>{day.day}</h2>
                  <ul>
                    {day.items.map((item) => (
                      <UsageRow key={item.seq} item={item} />
                    ))}
                  </ul>
                </section>
              ))
            )}
            {list.hasNextPage ? <LoadMoreButton loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} /> : null}
          </>
        )}
      </div>
    </OperatorShell>
  );
}

function UsageRow({ item }: { item: AiUsageItem }) {
  const time = timeFormat.format(new Date(item.createdAt));
  return (
    <li>
      <span className="ai-usage__main">
        <strong>{aiLabel(item.feature)}</strong>
        <span className="ai-usage__sub">
          {item.eventName ? <span>{item.eventName}</span> : null}
          <span>{item.userName ? `${time} · ${item.userName}` : time}</span>
        </span>
      </span>
      <span className="ai-usage__credits">
        {item.credits > 0 ? `${item.credits.toLocaleString("ko-KR")}크레딧` : "무료"}
      </span>
    </li>
  );
}
