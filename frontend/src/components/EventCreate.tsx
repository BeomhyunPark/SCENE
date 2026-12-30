import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { eventKind } from "../api/eventKinds";
import { DEFAULT_WORD_KEYS, type EventWordKeys } from "../api/eventWords";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import calendar from "../assets/event-create/calendar.svg";
import {
  copyEvent,
  createEvent,
  listEvents,
  type EventDetail,
  type EventType,
} from "../api/events";
import { EVENT_TYPE_OPTIONS } from "../api/eventTypes";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import { Select } from "./Select";
import { mayCreateEvents } from "../api/spaces";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { sentenceLines } from "./sentenceLines";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { OperatorShell } from "./OperatorShell";
import { OperatorStatus } from "./RequireOperator";
import { eventDateRange, formatSceneDate } from "./eventFormat";
import { createTask } from "../api/tasks";
import {
  getTaskSuggestAvailable,
  requestTaskSuggestions,
  type TaskSuggestionDraft,
} from "../api/taskSuggest";
import { AiButton } from "./AiButton";
import { AiPendingRow } from "./AiPendingRow";
import {
  budgetFromManWon,
  budgetInvalid,
  EMPTY_DRAFT,
  isEmptyOverview,
  putEventOverview,
  type OverviewDraft,
} from "../api/eventOverview";
import { EventOverviewFields } from "./EventOverviewFields";
import { EventDaysPicker } from "./EventDaysPicker";
import { periodOf, rangeDays } from "./eventDays";
import { startsDaily } from "./fieldState";
import { DEFAULT_TIME_ZONE } from "./eventTimeZone";
import { ZonePicker } from "./ZonePicker";
import { EventPlan, PlanEntry } from "./eventPlan/EventPlan";
import "./EventCreate.css";
import { useSay } from "./eventWordsContext";

const fieldMessage: Record<string, string> = {
  name: "행사명을 확인해 주세요.",
  startDate: "시작일을 확인해 주세요.",
  endDate: "종료일을 확인해 주세요.",
  place: "장소를 확인해 주세요.",
  timeZone: "시간대를 확인해 주세요.",
  eventType: "행사 유형을 다시 골라 주세요.",
};

export function EventCreate() {
  const t = useSay();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const spaces = useCurrentSpace();
  const [name, setName] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  // 띄엄띄엄 날짜 (#1324): the picked days when one is left out between start and end, else null.
  const [apart, setApart] = useState<string[] | null>(null);
  const [place, setPlace] = useState("");
  const [kind, setKind] = useState("");
  // 시간대 (#1343): asked of a trip abroad only; everyone else is in 한국 and never sees it.
  const [zone, setZone] = useState(DEFAULT_TIME_ZONE);
  const [openedAt] = useState(() => Date.now());
  // 목적·대상·예산 (#1208): optional, saved right after the event and read by the AI 준비 일정.
  const [overview, setOverview] = useState<OverviewDraft>(EMPTY_DRAFT);
  const [budgetWrong, setBudgetWrong] = useState(false);
  // A past event to take the settings from (#965, DEC-115). Empty is a plain new event.
  const [sourceId, setSourceId] = useState("");
  const [copyGroups, setCopyGroups] = useState(false);
  const [copyRooms, setCopyRooms] = useState(false);
  const [periodMissing, setPeriodMissing] = useState(false);
  const [nameMissing, setNameMissing] = useState(false);
  const [fieldError, setFieldError] = useState("");
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);
  // 질문 단계 (#1185): 1 어떤 행사, 2 언제·어디서 → 준비 일정 추천받고 만들기 (AI) → 3 준비 일정, or 추천 없이 만들기.
  // Step 3 comes after the event exists: the AI reads the stored event (DEC-100), nothing new goes out.
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [createdId, setCreatedId] = useState("");
  // 기획서로 만들기 (DEC-191): its own screens, in place of the questions.
  const [planning, setPlanning] = useState(false);
  const [drafts, setDrafts] = useState<TaskSuggestionDraft[]>([]);
  const [aiFailed, setAiFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [aiStart, setAiStart] = useState(false);
  const [unpicked, setUnpicked] = useState<number[]>([]);
  // The plan's limit of events in progress, when the server refused for it (#889).
  const [planLimit, setPlanLimit] = useState<number | null>(null);
  const spaceId = spaces.space?.spaceId ?? "";
  const mayCreate = spaces.space ? mayCreateEvents(spaces.space.role) : false;
  const past = useQuery({
    queryKey: queryKeys.events(spaceId, 0),
    queryFn: () => listEvents(spaceId, { page: 0, size: 100 }),
    enabled: mayCreate,
  });
  const pastEvents = past.data?.items ?? [];
  const aiAvailable = useQuery({
    queryKey: queryKeys.taskSuggest,
    queryFn: ({ signal }) => getTaskSuggestAvailable(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });

  if (spaces.isPending)
    return (
      <OperatorStatus
        title="새 행사 만들기"
        busy
        message="불러오는 중이에요."
      />
    );
  if (!spaces.space) {
    return (
      <OperatorStatus
        title="새 행사 만들기"
        message="아직 들어간 조직이 없어요"
      />
    );
  }
  if (!mayCreateEvents(spaces.space.role)) {
    return (
      <OperatorStatus
        title="새 행사 만들기"
        spaceName={spaces.space.name}
        message="행사는 조직 관리자가 만들어요. 관리자가 만든 행사에 운영 멤버로 추가되면 행사 목록에 보여요."
        leading={<BackLink to="/events" label="행사 목록" />}
      />
    );
  }
  const space = spaces.space;
  // A copy keeps its source's zone, so only a new trip abroad asks.
  const asksZone = !sourceId && eventKind(kind ? (kind as EventType) : null).abroad;
  // Offsets as on the first day, so summer time abroad reads right.
  const zoneAt = start ? Date.parse(`${start}T12:00:00Z`) : openedAt;

  /** Step 2's checks: a name and both days (#1185). True when it may go on. */
  function basicsReady(): boolean {
    const missingName = !name.trim();
    const missingPeriod = !start || !end;
    const wrongBudget = budgetInvalid(overview.budget);
    setNameMissing(missingName);
    setPeriodMissing(missingPeriod);
    setBudgetWrong(wrongBudget);
    return !missingName && !missingPeriod && !wrongBudget && end >= start;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAiStart(false);
    if (step === 2) await create(false);
  }

  async function ask(eventId: string) {
    setAsking(true);
    setAiFailed(false);
    setDrafts([]);
    setUnpicked([]);
    try {
      await requestTaskSuggestions(eventId, (draft) => setDrafts((current) => [...current, draft]));
    } catch {
      setAiFailed(true);
    } finally {
      setAsking(false);
    }
  }

  /** 준비 일정: the picked AI tasks, one by one like 추천 업무. A task that fails is left out. */
  async function addPlan() {
    setPending(true);
    for (const [index, item] of drafts.entries()) {
      if (unpicked.includes(index)) continue;
      await createTask(createdId, {
        title: item.title,
        ...(item.checklist.length > 0 ? { checklist: item.checklist } : {}),
        ...(item.dueDate ? { dueDate: item.dueDate } : {}),
      }).catch(() => undefined);
    }
    navigate(`/events/${createdId}`);
  }

  async function create(withAi: boolean) {
    const trimmed = name.trim();
    setFieldError("");
    setFormError("");
    if (!basicsReady()) {
      setStep(2);
      return;
    }
    setPending(true);
    try {
      const created: EventDetail = sourceId
        ? await copyEvent(sourceId, {
            name: trimmed,
            startDate: start,
            endDate: end,
            dates: apart ?? undefined,
            place: place.trim() || undefined,
            eventType: kind ? (kind as EventType) : undefined,
            groups: copyGroups,
            rooms: copyRooms,
          })
        : await createEvent(space.spaceId, {
            name: trimmed,
            startDate: start || undefined,
            endDate: end || undefined,
            dates: apart ?? undefined,
            place: place.trim() || undefined,
            eventType: kind ? (kind as EventType) : undefined,
            checkInDaily: startsDaily(kind as EventType) || undefined,
            words: kind ? kindWords(kind as EventType) : undefined,
            timeZone: asksZone && zone !== DEFAULT_TIME_ZONE ? zone : undefined,
          });
      queryClient.setQueryData(queryKeys.event(created.eventId), created);
      const filled = {
        purpose: overview.purpose.trim() || null,
        audience: overview.audience.trim() || null,
        budgetWon: budgetFromManWon(overview.budget),
      };
      // The event is made either way; an overview that fails to save can be put in 행사 설정.
      if (!isEmptyOverview(filled))
        await putEventOverview(created.eventId, filled).catch(() => undefined);
      await queryClient.invalidateQueries({
        queryKey: ["spaces", space.spaceId, "events"],
      });
      if (!withAi) {
        navigate(`/events/${created.eventId}`);
        return;
      }
      setCreatedId(created.eventId);
      setPending(false);
      // The plan's screen opens at once and fills up while the AI writes (#1363).
      setStep(3);
      await ask(created.eventId);
    } catch (caught) {
      if (isApiError(caught, "VALIDATION_FAILED")) {
        const field = caught.errors?.[0]?.field;
        setFieldError(field && fieldMessage[field] ? field : "");
        setStep(field === "eventType" ? 1 : 2);
        if (!field || !fieldMessage[field])
          setFormError("저장하지 못했어요. 다시 시도해 주세요.");
        return;
      }
      if (isApiError(caught, "PLAN_LIMIT_REACHED")) {
        const limit = caught.extensions.limit;
        setPlanLimit(typeof limit === "number" ? limit : 0);
        return;
      }
      if (isApiError(caught, "FORBIDDEN")) {
        setFormError("행사는 조직 관리자만 만들 수 있어요.");
        return;
      }
      if (sourceId && isApiError(caught) && caught.status === 404) {
        setFormError("가져올 행사를 찾지 못했어요.");
        return;
      }
      if (
        isApiError(caught, "NOT_A_MEMBER") ||
        (isApiError(caught) && caught.status === 404)
      ) {
        setFormError("이 조직에서 행사를 만들 수 없어요.");
        return;
      }
      setFormError("저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setPending(false);
    }
  }

  return (
    <OperatorShell
      title="새 행사 만들기"
      spaceName={space.name}
      leading={<BackLink to="/events" label="행사 목록" />}
    >
      <div className="event-create__body">
        {planning ? <EventPlan onBack={() => setPlanning(false)} /> : null}
        {step === 1 && !planning && aiAvailable.data === true ? <PlanEntry onOpen={() => setPlanning(true)} /> : null}
        <form
          className="event-create__form"
          hidden={planning}
          onSubmit={(event) => void submit(event)}
        >
          {step === 1 ? (
            <fieldset className="event-create__step">
              <legend className="event-create__title">어떤 행사인가요?</legend>
              <div className="event-create__kinds">
                {EVENT_TYPE_OPTIONS.map((type) => (
                  <button
                    key={type.value}
                    type="button"
                    className="event-create__kind scene-press scene-press--card"
                    aria-pressed={kind === type.value}
                    onClick={() => {
                      setKind(type.value);
                      setUnpicked([]);
                      setStep(2);
                    }}
                  >
                    {type.label}
                  </button>
                ))}
              </div>
              {fieldError === "eventType" ? (
                <p className="event-create__error" role="alert">
                  {fieldMessage.eventType}
                </p>
              ) : null}
            </fieldset>
          ) : null}
          {step === 2 ? (
            <fieldset className="event-create__step">
              <legend className="event-create__title">
                언제, 어디서 하나요?
              </legend>
              <div className="event-create__field">
                <label className="event-create__label" htmlFor="event-name">
                  행사명
                </label>
                <span className="event-create__control">
                  <input
                    id="event-name"
                    value={name}
                    placeholder="2026 가을 공동체 행사"
                    aria-invalid={nameMissing}
                    aria-describedby={
                      nameMissing ? "event-name-error" : undefined
                    }
                    onChange={(event) => {
                      setName(event.target.value);
                      setNameMissing(false);
                    }}
                  />
                </span>
                {nameMissing ? (
                  <p
                    id="event-name-error"
                    className="event-create__error"
                    role="alert"
                  >
                    행사명을 입력해 주세요.
                  </p>
                ) : null}
                {fieldError === "name" ? (
                  <p className="event-create__error" role="alert">
                    {fieldMessage.name}
                  </p>
                ) : null}
              </div>
              <div className="event-create__dates">
                <DateField
                  label="시작일"
                  id="event-start"
                  value={start}
                  onChange={(value) => {
                    setStart(value);
                    // The last day follows the first until it is set apart (#1185): a one-day event is one pick.
                    if (value && (!end || value > end)) setEnd(value);
                    setApart(null);
                    setPeriodMissing(false);
                  }}
                />
                <DateField
                  label="종료일"
                  id="event-end"
                  value={end}
                  min={start}
                  onChange={(value) => {
                    if (start && value < start) return;
                    setEnd(value);
                    setApart(null);
                    setPeriodMissing(false);
                  }}
                />
              </div>
              {start && end ? (
                <EventDaysPicker
                  id="event-days"
                  days={apart ?? rangeDays(start, end)}
                  onChange={(days) => {
                    const period = periodOf(days);
                    if (!period) return;
                    setStart(period.startDate);
                    setEnd(period.endDate);
                    setApart(period.dates);
                    setPeriodMissing(false);
                  }}
                />
              ) : null}
              {periodMissing ? (
                <p className="event-create__error" role="alert">
                  기간을 넣어 주세요.
                </p>
              ) : null}
              {fieldError === "startDate" ? (
                <p className="event-create__error" role="alert">
                  {fieldMessage.startDate}
                </p>
              ) : null}
              {fieldError === "endDate" ? (
                <p className="event-create__error" role="alert">
                  {fieldMessage.endDate}
                </p>
              ) : null}
              <div className="event-create__field">
                <label className="event-create__label" htmlFor="event-place">
                  장소
                </label>
                <span className="event-create__control">
                  <input
                    id="event-place"
                    value={place}
                    placeholder="드림공동체"
                    onChange={(event) => setPlace(event.target.value)}
                  />
                </span>
                {fieldError === "place" ? (
                  <p className="event-create__error" role="alert">
                    {fieldMessage.place}
                  </p>
                ) : null}
              </div>
              {asksZone ? (
                <div className="event-create__field">
                  <label className="event-create__label" id="event-zone-label" htmlFor="event-zone">
                    시간대
                  </label>
                  <span className="event-create__control">
                    <ZonePicker
                      id="event-zone"
                      aria-labelledby="event-zone-label"
                      aria-invalid={fieldError === "timeZone" || undefined}
                      value={zone}
                      atMs={zoneAt}
                      onChange={setZone}
                    />
                  </span>
                  {fieldError === "timeZone" ? (
                    <p className="event-create__error" role="alert">
                      {fieldMessage.timeZone}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <EventOverviewFields
                idPrefix="event-overview"
                optional
                value={overview}
                budgetInvalid={budgetWrong}
                onChange={(next) => {
                  setOverview(next);
                  setBudgetWrong(false);
                }}
              />
              {pastEvents.length > 0 ? (
                <div className="event-create__field">
                  <label
                    className="event-create__label"
                    id="event-source-label"
                    htmlFor="event-source"
                  >
                    지난 행사에서 가져오기 (선택)
                  </label>
                  <span className="event-create__control">
                    <Select
                      id="event-source"
                      aria-labelledby="event-source-label"
                      className={
                        sourceId === ""
                          ? "event-create__select event-create__select--empty"
                          : "event-create__select"
                      }
                      value={sourceId}
                      options={[
                        { value: "", label: "가져오지 않음" },
                        ...pastEvents.map((item) => {
                          const dates = eventDateRange(item);
                          return {
                            value: item.eventId,
                            label: dates
                              ? `${item.name} · ${dates}`
                              : item.name,
                          };
                        }),
                      ]}
                      onChange={(value) => {
                        setSourceId(value);
                        setPeriodMissing(false);
                        const source = pastEvents.find(
                          (item) => item.eventId === value,
                        );
                        if (source) {
                          setPlace(source.place ?? "");
                          if (source.eventType) setKind(source.eventType);
                        }
                      }}
                    />
                  </span>
                  {sourceId ? (
                    <div
                      className="event-create__copy-options"
                      role="group"
                      aria-label="함께 가져올 것"
                    >
                      <label className="event-create__check">
                        <input
                          type="checkbox"
                          checked={copyGroups}
                          onChange={(event) =>
                            setCopyGroups(event.target.checked)
                          }
                        />
                        {t`조 이름`}
                      </label>
                      <label className="event-create__check">
                        <input
                          type="checkbox"
                          checked={copyRooms}
                          onChange={(event) =>
                            setCopyRooms(event.target.checked)
                          }
                        />
                        방 목록
                      </label>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </fieldset>
          ) : null}
          {step === 3 ? (
            <fieldset className="event-create__step">
              <legend className="event-create__title">준비 일정</legend>
              {aiFailed ? (
                <p className="event-create__error" role="alert">
                  {drafts.length > 0 ? "추천을 다 받지 못했어요." : "추천을 받지 못했어요."}
                </p>
              ) : null}
              {drafts.length > 0 || asking ? (
                <ul className="event-create__plan" aria-busy={asking || undefined}>
                  {drafts.map((item, index) => (
                    <li key={`${index}:${item.title}`}>
                      <label className="event-create__check">
                        <input
                          type="checkbox"
                          checked={!unpicked.includes(index)}
                          onChange={(change) =>
                            setUnpicked((current) =>
                              change.target.checked
                                ? current.filter((at) => at !== index)
                                : [...current, index],
                            )
                          }
                        />
                        <span>{item.title}</span>
                        <span className="event-create__plan-date">
                          {item.dueDate ? `${planDate(item.dueDate)}쯤` : "미정"}
                        </span>
                      </label>
                    </li>
                  ))}
                  {asking ? <AiPendingRow /> : null}
                </ul>
              ) : null}
            </fieldset>
          ) : null}
          {formError ? (
            <p className="event-create__error" role="alert">
              {sentenceLines(formError)}
            </p>
          ) : null}
          <div className="event-create__actions">
            {step === 1 ? (
              <Button
                type="button"
                variant="secondary"
                size={40}
                onClick={() => navigate("/events")}
              >
                취소
              </Button>
            ) : null}
            {step === 2 ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size={40}
                  className="event-create__back"
                  disabled={pending}
                  onClick={() => setStep(1)}
                >
                  이전
                </Button>
                <Button
                  type="submit"
                  variant={
                    sourceId || aiAvailable.data !== true
                      ? "primary"
                      : "tertiary"
                  }
                  size={40}
                  loading={pending && !aiStart}
                >
                  {sourceId || aiAvailable.data !== true
                    ? "행사 만들기"
                    : "추천 없이 만들기"}
                </Button>
                {!sourceId && aiAvailable.data === true ? (
                  <AiButton
                    type="button"
                    variant="primary"
                    size={40}
                    className="event-create__ai"
                    loading={asking || (pending && aiStart)}
                    disabled={pending || asking}
                    onClick={() => {
                      setAiStart(true);
                      if (basicsReady()) void create(true);
                    }}
                  >
                    준비 일정 추천받고 만들기
                  </AiButton>
                ) : null}
              </>
            ) : null}
            {step === 3 ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size={40}
                  disabled={pending}
                  onClick={() => navigate(`/events/${createdId}`)}
                >
                  건너뛰기
                </Button>
                {aiFailed ? (
                  <AiButton
                    type="button"
                    variant={drafts.length > 0 ? "secondary" : "primary"}
                    size={40}
                    disabled={pending}
                    onClick={() => void ask(createdId)}
                  >
                    다시 추천받기
                  </AiButton>
                ) : null}
                {!aiFailed || drafts.length > 0 ? (
                  <Button
                    type="button"
                    variant="primary"
                    size={40}
                    loading={pending}
                    disabled={asking || drafts.length === unpicked.length}
                    onClick={() => void addPlan()}
                  >
                    할 일 넣기 ({drafts.length - unpicked.length})
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        </form>
      </div>
      {planLimit !== null ? (
        <ConfirmDialog
          title={
            planLimit > 0
              ? `지금 플랜에서는 진행 중인 행사를 ${planLimit}개까지 만들 수 있어요`
              : "지금 플랜으로는 행사를 더 만들 수 없어요"
          }
          dismiss="닫기"
          onClose={() => setPlanLimit(null)}
          actions={
            space.role === "OWNER" ? (
              <DialogAction
                variant="primary"
                onClick={() => navigate("/organization/plan")}
              >
                플랜 보기
              </DialogAction>
            ) : null
          }
        >
          <p>
            {space.role === "OWNER"
              ? "플랜을 바꾸거나 끝난 행사를 종료하면 새 행사를 만들 수 있어요."
              : "플랜은 조직 대표 관리자가 바꿀 수 있어요."}
          </p>
        </ConfirmDialog>
      ) : null}
    </OperatorShell>
  );
}

/** "2027-01-06" → "1월 6일". */
function planDate(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${month}월 ${day}일`;
}

/** The kind's first words (#1302), or nothing for 또래·집회·조 so a 수련회 sends what it always sent. */
function kindWords(type: EventType): EventWordKeys | undefined {
  const words = eventKind(type).words;
  const same = (Object.keys(DEFAULT_WORD_KEYS) as (keyof EventWordKeys)[]).every((key) => words[key] === DEFAULT_WORD_KEYS[key]);
  return same ? undefined : words;
}

export function DateField({
  label,
  id,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  id: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);

  function open() {
    const input = picker.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      input.focus();
    }
  }

  function openFromKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    open();
  }

  return (
    <div className="event-create__field">
      <label className="event-create__label" htmlFor={id}>
        {label}
      </label>
      <span className="event-create__control">
        <input
          id={id}
          readOnly
          value={value ? formatSceneDate(value) : ""}
          placeholder="YYYY. M. D"
          onClick={open}
          onKeyDown={openFromKey}
        />
        {/* Lies invisibly over the box and takes taps and clicks itself, so the browser opens its own
            picker (#771). Keyboard and screen readers stay on the labelled field above. */}
        <input
          ref={picker}
          id={`${id}-picker`}
          className="event-create__picker"
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          min={min || undefined}
          max={max || undefined}
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            if ((min && next && next < min) || (max && next && next > max)) {
              event.target.value = value;
              return;
            }
            onChange(next);
          }}
        />
        <button
          className="event-create__calendar scene-press scene-press--quiet"
          type="button"
          aria-label={`${label} 선택`}
          onClick={open}
        >
          <img src={calendar} alt="" />
        </button>
      </span>
    </div>
  );
}
