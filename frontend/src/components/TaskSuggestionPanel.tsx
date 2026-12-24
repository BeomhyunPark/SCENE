import { useEffect, useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EVENT_TYPE_OPTIONS } from "../api/eventTypes";
import type { EventType } from "../api/events";
import { getEvent } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import { isApiError } from "../api/errors";
import { getTaskSuggestAvailable, requestTaskSuggestions } from "../api/taskSuggest";
import { createTask } from "../api/tasks";
import { taskSuggester as defaultSuggester, templateDueDate, toDurationBucket } from "../ai/taskSuggestions";
import type { TaskSuggester, TaskSuggestion } from "../ai/taskSuggestions";
import { AiCreditLine } from "./AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "./aiCredits";
import { AiButton } from "./AiButton";
import { AiPendingRow } from "./AiPendingRow";
import { Button } from "./Button";
import { ChoiceChips } from "./ChoiceChips";
import { localDate } from "./participant/scheduleNow";
import { eventTimeZone } from "./eventTimeZone";
import "./TaskSuggestionPanel.css";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

const TYPES: EventType[] = [
  "RETREAT",
  "VISION_TRIP",
  "OUTREACH",
  "SHORT_TERM_MISSION",
  "BIBLE_SCHOOL",
  "CAMP",
  "WORKSHOP",
  "OTHER",
];

/** "2027-01-06" → "1월 6일". */
function dueText(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${month}월 ${day}일`;
}

/** A template's date is only a hint (DEC-127, user 2026-12-14): "1월 19일쯤". An AI one keeps "까지". */
function whenText(item: TaskSuggestion): string {
  if (!item.dueDate) return " · 미정";
  return item.daysBefore === undefined ? ` · ${dueText(item.dueDate)}까지` : ` · ${dueText(item.dueDate)}쯤`;
}

export function TaskSuggestionPanel({
  eventId,
  titles,
  suggester = defaultSuggester,
  onPlanAdded,
}: {
  eventId: string;
  titles: string[];
  suggester?: TaskSuggester;
  /** Called after tasks were put into an event that had none (DEC-127). */
  onPlanAdded?: () => void;
}) {
  const queryClient = useQueryClient();
  const t = useSay();
  const event = useQuery({
    queryKey: queryKeys.event(eventId),
    queryFn: () => getEvent(eventId),
    enabled: eventId.length > 0,
  });
  const typeHintId = useId();
  const [picked, setPicked] = useState<EventType | "COMMON" | undefined>(undefined);
  const [more, setMore] = useState(false);
  const [suggestions, setSuggestions] = useState<TaskSuggestion[]>([]);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [added, setAdded] = useState(0);
  const [missed, setMissed] = useState(0);
  const [pending, setPending] = useState(false);
  // "AI에게 추천받기" (DEC-100): a button, only when the server has a key. Its answer takes the list's place.
  const aiAvailable = useQuery({
    queryKey: queryKeys.taskSuggest,
    queryFn: ({ signal }) => getTaskSuggestAvailable(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const [ai, setAi] = useState<TaskSuggestion[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [aiFailure, setAiFailure] = useState<"failed" | "limit" | "credits" | null>(null);
  const refreshCredits = useRefreshAiCredits(eventId);

  const serverType = event.data?.eventType ?? null;
  const eventType = picked === "COMMON" ? null : (picked ?? serverType);
  const durationBucket = toDurationBucket(event.data?.startDate ?? null, event.data?.endDate ?? null);

  const ready = event.data !== undefined;
  const startDate = event.data?.startDate ?? null;
  // Today in the event zone (DEC-131); a string, so it only changes when the day does.
  const [openedAt] = useState(() => Date.now());
  const today = localDate(openedAt, eventTimeZone(event.data));
  // An event with no task yet gets the whole plan picked (DEC-127): one press puts it in.
  const fresh = titles.length === 0;

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);
    let alive = true;
    const onAbort = () => {
      if (alive) setFailed(true);
    };
    controller.signal.addEventListener("abort", onAbort);
    queueMicrotask(() => {
      if (alive) setFailed(false);
    });
    suggester
      .suggestTasks({ eventType, durationBucket }, { signal: controller.signal })
      .then((next) => {
        if (!alive || controller.signal.aborted) return;
        // 받은 뒤에는 시간 제한을 끈다: 끄지 않으면 3초 뒤 abort가 실패로 바꾼다 (#521).
        window.clearTimeout(timer);
        controller.signal.removeEventListener("abort", onAbort);
        setSuggestions(
          next
            // A template says 조·조장·집회 in the event's words, as the menus do (#1343).
            .map((item) => (item.source === "TEMPLATE" ? { ...item, title: t(item.title), checklist: item.checklist.map((line) => t(line)) } : item))
            .map((item) =>
              item.daysBefore === undefined || item.dueDate
                ? item
                : { ...item, dueDate: templateDueDate(startDate, item.daysBefore, today) },
            ),
        );
        setSelected(fresh ? next.map((item) => item.suggestionId) : []);
      })
      .catch(() => {
        window.clearTimeout(timer);
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      controller.signal.removeEventListener("abort", onAbort);
      controller.abort();
    };
    // `fresh` is read when the list arrives, not watched: adding the first tasks must not reload it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, eventType, durationBucket, suggester, startDate, today, t]);

  const taken = new Set(titles.map((title) => title.trim()));
  const shown = ai ?? suggestions;

  async function ask() {
    setAsking(true);
    setAiFailure(null);
    if (ai !== null) {
      setAi(null);
      setSelected([]);
    }
    try {
      // The list so far stays until the first answer takes its place (#1363).
      const drafts: TaskSuggestion[] = [];
      await requestTaskSuggestions(eventId, (draft) => {
        drafts.push({
          suggestionId: `AI:${drafts.length}:${draft.title}`,
          title: draft.title,
          checklist: draft.checklist,
          source: "AI",
          dueDate: draft.dueDate,
        });
        setAi([...drafts]);
        if (drafts.length === 1) setSelected([]);
      });
      if (drafts.length === 0) {
        setAi([]);
        setSelected([]);
      }
    } catch (error) {
      setAiFailure(isApiError(error, "AI_CREDITS_EXHAUSTED") ? "credits" : isApiError(error, "AI_DAILY_LIMIT") ? "limit" : "failed");
    } finally {
      setAsking(false);
      refreshCredits();
    }
  }

  async function addSelected() {
    const chosen = shown.filter(
      (item) => selected.includes(item.suggestionId) && !taken.has(item.title),
    );
    if (chosen.length === 0) return;
    setPending(true);
    setAdded(0);
    setMissed(0);
    const still: string[] = [];
    let ok = 0;
    for (const item of chosen) {
      try {
        await createTask(eventId, {
          title: item.title,
          ...(item.checklist.length > 0 ? { checklist: item.checklist } : {}),
          ...(item.dueDate ? { dueDate: item.dueDate } : {}),
        });
        ok += 1;
      } catch {
        still.push(item.suggestionId);
      }
    }
    setSelected(still);
    setAdded(ok);
    setMissed(still.length);
    setPending(false);
    if (ok > 0) {
      await queryClient.invalidateQueries({ queryKey: ["events", eventId, "tasks"] });
      if (taken.size === 0) onPlanAdded?.();
    }
  }

  if (event.isPending) return <p className="task-suggest__note">불러오는 중이에요.</p>;
  if (!event.data) return null;

  return (
    <section className="task-suggest" aria-label="추천 할 일">
      <h3 className="task-suggest__title">추천 할 일</h3>
      {serverType === null ? (
        <div className="task-suggest__chips">
          <p id={typeHintId}>행사 유형을 고르면 더 맞는 추천을 볼 수 있어요.</p>
          <ChoiceChips
            aria-labelledby={typeHintId}
            options={EVENT_TYPE_OPTIONS}
            value={picked}
            onChange={(next) => {
              setAi(null);
              setPicked(next);
            }}
          />
        </div>
      ) : null}
      {failed && ai === null ? (
        <p role="status">{sentenceLines("추천을 불러오지 못했어요. 직접 추가해 주세요.")}</p>
      ) : (
        <ul className="task-suggest__list">
          {shown.map((item) => {
            const exists = taken.has(item.title);
            return (
              <li key={item.suggestionId}>
                <label>
                  <input
                    type="checkbox"
                    checked={!exists && selected.includes(item.suggestionId)}
                    disabled={exists}
                    onChange={(change) => {
                      setSelected((current) =>
                        change.target.checked
                          ? [...current, item.suggestionId]
                          : current.filter((id) => id !== item.suggestionId),
                      );
                    }}
                  />
                  <span>{item.title}</span>
                  {exists ? <span>이미 있어요</span> : null}
                </label>
                <p className="task-suggest__preview">
                  {item.checklist.join(", ")}
                  {whenText(item)}
                </p>
              </li>
            );
          })}
          {asking && ai !== null ? <AiPendingRow /> : null}
        </ul>
      )}
      {ai !== null && ai.length === 0 ? <p className="task-suggest__note">더 추천할 할 일이 없어요.</p> : null}
      {aiFailure ? (
        <p role="alert">
          {sentenceLines(
            aiFailure === "credits"
              ? `${AI_CREDITS_EXHAUSTED_TEXT} 직접 추가해 주세요.`
              : aiFailure === "limit"
                ? "오늘은 더 추천받을 수 없어요."
                : ai !== null
                  ? "추천을 다 받지 못했어요."
                  : "추천을 받지 못했어요. 직접 추가해 주세요.",
          )}
        </p>
      ) : null}
      {added > 0 ? <p role="status">할 일 {added}개를 추가했어요.</p> : null}
      {missed > 0 ? <p role="alert">{sentenceLines(`${missed}개는 추가하지 못했어요. 다시 시도해 주세요.`)}</p> : null}
      <div className="task-suggest__actions">
        <Button
          type="button"
          variant="primary"
          size={40}
          loading={pending}
          disabled={selected.length === 0}
          onClick={() => void addSelected()}
        >
          선택한 할 일 추가 ({selected.length})
        </Button>
        {aiAvailable.data === true ? (
          <AiButton type="button" variant="secondary" size={40} loading={asking} disabled={asking} onClick={() => void ask()}>
            AI에게 추천받기
          </AiButton>
        ) : null}
        <Button type="button" variant="tertiary" size={40} onClick={() => setMore((open) => !open)}>
          다른 추천도 보기
        </Button>
      </div>
      {aiAvailable.data === true ? <AiCreditLine eventId={eventId} /> : null}
      {more ? (
        <ChoiceChips
          aria-label="다른 추천"
          options={[
            { value: "COMMON", label: "공통" },
            ...TYPES.map((type) => ({ value: type, label: EVENT_TYPE_OPTIONS.find((option) => option.value === type)?.label })),
          ]}
          value={picked}
          onChange={(next) => {
            setAi(null);
            setPicked(next);
          }}
        />
      ) : null}
    </section>
  );
}
