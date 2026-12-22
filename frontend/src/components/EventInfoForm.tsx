import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { shiftEventDates, updateEvent, type EventDetail, type UpdateEventInput } from "../api/events";
import { getCheckInSummary } from "../api/checkIns";
import { getForm, listForms } from "../api/forms";
import { getMyPermissions } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { Button } from "./Button";
import { sentenceLines } from "./sentenceLines";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { DateField } from "./EventCreate";
import { formatKoreanDate, formatSceneDate } from "./eventFormat";
import { localDate } from "./participant/scheduleNow";
import { dayLabel } from "./taskMonth";
import {
  budgetFromManWon,
  budgetInvalid,
  getEventOverview,
  manWonText,
  EMPTY_DRAFT,
  putEventOverview,
  type EventOverview,
  type OverviewDraft,
} from "../api/eventOverview";
import { EventOverviewFields } from "./EventOverviewFields";
import { Select } from "./Select";
import { eventTimeZone, timeZoneLabel, timeZoneOptions } from "./eventTimeZone";
import { showsCheckInChoice, startsDaily } from "./fieldState";
import { eventKind } from "../api/eventKinds";
import { EVENT_TYPE_OPTIONS, eventTypeLabel } from "../api/eventTypes";
import type { EventType } from "../api/events";
import {
  COHORT_WORDS,
  GROUP_WORDS,
  MEETING_WORDS,
  cohortWordLabel,
  eventWords,
  groupWordLabel,
  meetingWordLabel,
  type EventWordKeys,
} from "../api/eventWords";
import { EventDaysPicker } from "./EventDaysPicker";
import { apartPeriod, periodOf, rangeDays } from "./eventDays";
import "./EventCreate.css";
import "./EventInfoForm.css";

const DAY_MS = 24 * 60 * 60 * 1000;

function days(start: string, end: string): number {
  return Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1;
}

function addDays(iso: string, count: number): string {
  return new Date(Date.parse(iso) + count * DAY_MS).toISOString().slice(0, 10);
}

/** 날마다 도착·귀가 (#1305): the two ways 현장 운영 records, as the Select shows them. */
const CHECK_IN_OPTIONS = [
  { value: "once", label: "행사 동안 한 번" },
  { value: "daily", label: "날마다" },
] as const;

function periodLabel(start: string, end: string): string {
  return start === end ? dayLabel(start) : `${dayLabel(start)} ~ ${dayLabel(end)}`;
}

/**
 * 행사 정보: the period and place of an event that already exists (DEC-092, #252). An operator with
 * EVENT_UPDATE changes them; the form setup, its questions, and the schedule's meal slots follow on
 * the server. Once an application is in, the period keeps its length: only a new start date is
 * picked, and "날짜 옮기기" moves everything after a confirm (#916). 시간대 (DEC-131) is the zone the
 * dates and times are in, saved with the same 저장.
 */
export function EventInfoForm({ event }: { event: EventDetail }) {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(event.eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(event.eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  // The server refuses event info edits once the event is ended or archived (#802).
  const open = event.lifecycleStatus !== "ENDED" && event.lifecycleStatus !== "ARCHIVED";
  const mayEdit = permissions.data?.effective.includes("EVENT_UPDATE") ?? false;
  const mayUpdate = open && mayEdit;
  // Only once the permissions are known: until then the form stays, so an Owner sees no flicker.
  const readOnly = !open || (permissions.isSuccess && !mayEdit);
  const [name, setName] = useState(event.name);
  const [start, setStart] = useState(event.startDate ?? "");
  const [end, setEnd] = useState(event.endDate ?? "");
  // 띄엄띄엄 날짜 (#1324): the picked days when one is left out between start and end, else null.
  const [apart, setApart] = useState<string[] | null>(event.dates ?? null);
  const [place, setPlace] = useState(event.place ?? "");
  // 행사 종류 (#1343): picked by mistake, it changes until the first application.
  const [type, setType] = useState<EventType | null>(event.eventType);
  const savedZone = eventTimeZone(event);
  const [zone, setZone] = useState(savedZone);
  const savedDaily = Boolean(event.checkInDaily);
  const [daily, setDaily] = useState(savedDaily);
  const checkInChoice = showsCheckInChoice(event);
  // 또래·집회·조 (#1302): how this event says them, on every screen.
  const savedWords = eventWords(event.words).keys;
  const [words, setWords] = useState<EventWordKeys>(savedWords);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);
  // DEC-111 §7: the PATCH refused with CONFIRMATION_REQUIRED (check-ins of an ACTIVE event whose start moves later).
  const [resetCount, setResetCount] = useState<number | null>(null);
  const [openedAt] = useState(() => Date.now());
  const today = localDate(openedAt, savedZone);
  // 목적·대상·예산 (#1208): its own endpoint, saved with the same 저장.
  const overview = useQuery({
    queryKey: queryKeys.eventOverview(event.eventId),
    queryFn: ({ signal }) => getEventOverview(event.eventId, signal),
  });
  const [draft, setDraft] = useState<OverviewDraft>(EMPTY_DRAFT);
  const [seeded, setSeeded] = useState<EventOverview | undefined>(undefined);
  if (overview.data && overview.data !== seeded) {
    setSeeded(overview.data);
    setDraft(toDraft(overview.data));
  }
  const savedDraft = seeded ? toDraft(seeded) : EMPTY_DRAFT;
  const overviewChanged =
    Boolean(seeded) &&
    (draft.purpose.trim() !== savedDraft.purpose ||
      draft.audience.trim() !== savedDraft.audience ||
      budgetFromManWon(draft.budget) !== budgetFromManWon(savedDraft.budget));
  const [budgetWrong, setBudgetWrong] = useState(false);
  const saveOverview = useMutation({
    mutationFn: () =>
      putEventOverview(event.eventId, {
        purpose: draft.purpose.trim() || null,
        audience: draft.audience.trim() || null,
        budgetWon: budgetFromManWon(draft.budget),
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.eventOverview(event.eventId), saved);
      setMessage((current) => current ?? { text: "저장했어요.", error: false });
    },
    onError: (error) => {
      if (isApiError(error, "FORBIDDEN")) setMessage({ text: "행사 정보를 고칠 권한이 없어요.", error: true });
      else setMessage({ text: "저장하지 못했어요. 다시 시도해 주세요.", error: true });
    },
  });

  // The form is locked once an application is in (DEC-068): then the period only moves (#916).
  const forms = useQuery({
    queryKey: queryKeys.forms(event.eventId, 0),
    queryFn: () => listForms(event.eventId, { page: 0, size: 20 }),
    enabled: mayUpdate,
  });
  const formId = forms.data?.items[0]?.formId ?? "";
  const form = useQuery({
    queryKey: queryKeys.form(event.eventId, formId),
    queryFn: () => getForm(event.eventId, formId),
    enabled: mayUpdate && Boolean(formId),
  });
  const shiftOnly = Boolean(form.data?.locked && event.startDate && event.endDate);
  const length = event.startDate && event.endDate ? days(event.startDate, event.endDate) : 1;
  const shiftedEnd = start ? addDays(start, length - 1) : "";
  // Check-ins made for the old dates are cancelled with the move; the dialog says how many (#916).
  const checkIns = useQuery({
    queryKey: queryKeys.checkInSummary(event.eventId),
    queryFn: ({ signal }) => getCheckInSummary(event.eventId, signal),
    enabled: confirming,
    staleTime: 0,
    // Without the count the server still asks once more (CONFIRMATION_REQUIRED with the count).
    retry: false,
  });
  const [serverCheckedIn, setServerCheckedIn] = useState<number | null>(null);
  const checkedIn = serverCheckedIn ?? checkIns.data?.checkedIn ?? 0;

  const periodChanged =
    start !== (event.startDate ?? "") || end !== (event.endDate ?? "") || (apart ?? []).join() !== (event.dates ?? []).join();
  const nameChanged = name.trim() !== event.name;
  const placeChanged = place.trim() !== (event.place ?? "");
  const typeChanged = type !== null && type !== event.eventType;
  const zoneChanged = zone !== savedZone;
  const dailyChanged = daily !== savedDaily;
  const changedWords = (Object.keys(words) as (keyof EventWordKeys)[]).filter((key) => words[key] !== savedWords[key]);
  const wordsChanged = changedWords.length > 0;
  // Offsets as they will be on the first day, so summer time abroad reads right.
  const zoneAt = event.startDate ? Date.parse(`${event.startDate}T12:00:00Z`) : openedAt;
  const save = useMutation({
    mutationFn: (input: UpdateEventInput) => updateEvent(event.eventId, input),
    onSuccess: async (saved) => {
      setResetCount(null);
      queryClient.setQueryData(queryKeys.event(event.eventId), saved);
      setName(saved.name);
      setStart(saved.startDate ?? "");
      setEnd(saved.endDate ?? "");
      setApart(saved.dates ?? null);
      setPlace(saved.place ?? "");
      setType(saved.eventType);
      setZone(eventTimeZone(saved));
      setDaily(Boolean(saved.checkInDaily));
      setWords(eventWords(saved.words).keys);
      setMessage({ text: savedText("저장했어요.", saved), error: false });
      // The form setup, its questions, and the schedule follow a new period on the server.
      await queryClient.invalidateQueries({ predicate: (query) => query.queryKey.includes(event.eventId) });
    },
    onError: (error) => {
      if (isApiError(error, "CONFIRMATION_REQUIRED") && typeof error.extensions.checkedInCount === "number") {
        setResetCount(error.extensions.checkedInCount);
        return;
      }
      setResetCount(null);
      if (isApiError(error, "FIELD_LOCKED") && save.variables?.eventType) {
        setMessage({ text: "신청이 들어와서 행사 종류를 바꿀 수 없어요.", error: true });
        setType(event.eventType);
        setWords(savedWords);
        setDaily(savedDaily);
        void queryClient.invalidateQueries({ queryKey: queryKeys.forms(event.eventId, 0) });
        if (formId) void queryClient.invalidateQueries({ queryKey: queryKeys.form(event.eventId, formId) });
      } else if (isApiError(error, "FIELD_LOCKED")) {
        setMessage({ text: "신청이 들어와서 나이 표기를 바꿀 수 없어요.", error: true });
        setWords((current) => ({ ...current, cohort: savedWords.cohort }));
        void queryClient.invalidateQueries({ queryKey: queryKeys.forms(event.eventId, 0) });
        if (formId) void queryClient.invalidateQueries({ queryKey: queryKeys.form(event.eventId, formId) });
      } else if (isApiError(error, "EVENT_PERIOD_LOCKED")) {
        setMessage({ text: "신청이 들어와서 기간을 바꿀 수 없어요.", error: true });
        // The form became locked since it was read: show the date shift instead.
        void queryClient.invalidateQueries({ queryKey: queryKeys.forms(event.eventId, 0) });
        if (formId) void queryClient.invalidateQueries({ queryKey: queryKeys.form(event.eventId, formId) });
        setStart(event.startDate ?? "");
        setEnd(event.endDate ?? "");
        setApart(event.dates ?? null);
      } else if (isApiError(error, "VALIDATION_FAILED")) {
        const field = error.errors?.[0]?.field;
        if (field === "endDate" && start && end && (apart?.length ?? days(start, end)) > 10) {
          setMessage({ text: "행사 기간이 10일을 넘으면 신청서 설정을 쓸 수 없어요.", error: true });
        } else if (field === "name") {
          setMessage({ text: "행사명을 확인해 주세요.", error: true });
        } else if (field === "place") {
          setMessage({ text: "장소를 확인해 주세요.", error: true });
        } else if (field === "timeZone") {
          setMessage({ text: "시간대를 확인해 주세요.", error: true });
        } else {
          setMessage({ text: "기간을 확인해 주세요.", error: true });
        }
      } else if (isApiError(error, "FORBIDDEN")) {
        setMessage({ text: "행사 정보를 고칠 권한이 없어요.", error: true });
      } else {
        setMessage({ text: "저장하지 못했어요. 다시 시도해 주세요.", error: true });
      }
    },
  });

  const shift = useMutation({
    mutationFn: () => shiftEventDates(event.eventId, start, checkedIn > 0),
    onSuccess: async (saved) => {
      setConfirming(false);
      queryClient.setQueryData(queryKeys.event(event.eventId), saved);
      setStart(saved.startDate ?? "");
      setEnd(saved.endDate ?? "");
      setMessage({ text: savedText("날짜를 옮겼어요.", saved), error: false });
      await queryClient.invalidateQueries({ predicate: (query) => query.queryKey.includes(event.eventId) });
    },
    onError: (error) => {
      if (isApiError(error, "CONFIRMATION_REQUIRED") && typeof error.extensions.checkedInCount === "number") {
        // Someone checked in since the dialog opened: show the count and ask once more.
        setServerCheckedIn(error.extensions.checkedInCount);
        return;
      }
      setConfirming(false);
      if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) {
        setMessage({ text: "끝난 행사는 날짜를 옮길 수 없어요.", error: true });
      } else if (isApiError(error, "FORBIDDEN")) {
        setMessage({ text: "행사 정보를 고칠 권한이 없어요.", error: true });
      } else {
        setMessage({ text: "날짜를 옮기지 못했어요. 다시 시도해 주세요.", error: true });
      }
    },
  });

  function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (periodChanged && (!start || !end)) {
      setMessage({ text: "시작일과 종료일을 모두 넣어 주세요.", error: true });
      return;
    }
    if (!name.trim()) {
      setMessage({ text: "행사명을 입력해 주세요.", error: true });
      return;
    }
    if (budgetInvalid(draft.budget)) {
      setBudgetWrong(true);
      return;
    }
    const input: UpdateEventInput = {};
    if (nameChanged) input.name = name.trim();
    if (periodChanged && !shiftOnly) {
      input.startDate = start;
      input.endDate = end;
      if (apart) input.dates = apart;
    }
    if (placeChanged) input.place = place.trim() || null;
    if (typeChanged && type) input.eventType = type;
    if (zoneChanged) input.timeZone = zone;
    if (dailyChanged) input.checkInDaily = daily;
    if (wordsChanged) input.words = Object.fromEntries(changedWords.map((key) => [key, words[key]]));
    setMessage(null);
    setResetCount(null);
    if (overviewChanged) saveOverview.mutate();
    if (Object.keys(input).length > 0) save.mutate(input);
  }

  /** "저장했어요." and, when the save moved an ACTIVE event back to 준비 중 (DEC-111 §7), that too. */
  function savedText(done: string, saved: EventDetail): string {
    return event.lifecycleStatus === "ACTIVE" && saved.lifecycleStatus === "DRAFT" ? `${done} 행사가 준비 중으로 돌아갔어요.` : done;
  }

  // The shift dialog says ahead that an ACTIVE event goes back to 준비 중; the server decides (DEC-111 §7).
  const shiftReturns = event.lifecycleStatus === "ACTIVE" && start > today;

  if (readOnly) {
    return (
      <section className="event-info" aria-labelledby="event-info-title">
        <h3 id="event-info-title" className="event-info__title">
          행사 정보
        </h3>
        <dl className="event-info__values">
          <div>
            <dt>행사명</dt>
            <dd>{event.name}</dd>
          </div>
          {event.dates ? (
            <div>
              <dt>날짜</dt>
              <dd>{apartPeriod(event.dates)}</dd>
            </div>
          ) : (
            <>
              <div>
                <dt>시작일</dt>
                <dd>{event.startDate ? formatKoreanDate(event.startDate) : "-"}</dd>
              </div>
              <div>
                <dt>종료일</dt>
                <dd>{event.endDate ? formatKoreanDate(event.endDate) : "-"}</dd>
              </div>
            </>
          )}
          <div>
            <dt>행사 종류</dt>
            <dd>{eventTypeLabel(event.eventType) ?? "-"}</dd>
          </div>
          <div>
            <dt>장소</dt>
            <dd>{event.place || "-"}</dd>
          </div>
          <div>
            <dt>시간대</dt>
            <dd>{timeZoneLabel(savedZone, zoneAt)}</dd>
          </div>
          {checkInChoice ? (
            <div>
              <dt>도착·귀가</dt>
              <dd>{CHECK_IN_OPTIONS[savedDaily ? 1 : 0].label}</dd>
            </div>
          ) : null}
          <div>
            <dt>나이 표기</dt>
            <dd>{cohortWordLabel(savedWords.cohort)}</dd>
          </div>
          <div>
            <dt>모임 칸</dt>
            <dd>{meetingWordLabel(savedWords.meeting)}</dd>
          </div>
          <div>
            <dt>묶음 이름</dt>
            <dd>{groupWordLabel(savedWords.group)}</dd>
          </div>
          <div>
            <dt>목적</dt>
            <dd>{overview.data?.purpose || "-"}</dd>
          </div>
          <div>
            <dt>대상</dt>
            <dd>{overview.data?.audience || "-"}</dd>
          </div>
          <div>
            <dt>예산</dt>
            <dd>{overview.data?.budgetWon != null ? `${manWonText(overview.data.budgetWon)}만 원` : "-"}</dd>
          </div>
        </dl>
        {open ? <p className="event-info__saved">행사 정보를 바꿀 권한이 없어요.</p> : null}
      </section>
    );
  }

  return (
    <form className="event-info" aria-labelledby="event-info-title" onSubmit={submit}>
      <h3 id="event-info-title" className="event-info__title">
        행사 정보
      </h3>
      <fieldset className="event-info__fields" disabled={!mayUpdate}>
        <div className="event-create__field">
          <label className="event-create__label" htmlFor="event-info-name">
            행사명
          </label>
          <span className="event-create__control">
            <input
              id="event-info-name"
              value={name}
              onChange={(changeEvent) => {
                setMessage(null);
                setName(changeEvent.target.value);
              }}
            />
          </span>
        </div>
        {shiftOnly ? (
          <>
            <div className="event-create__dates">
              <DateField
                label="시작일"
                id="event-info-start"
                value={start}
                onChange={(value) => {
                  setMessage(null);
                  setStart(value);
                }}
              />
              <div className="event-create__field">
                <label className="event-create__label" htmlFor="event-info-end">
                  종료일
                </label>
                <span className="event-create__control">
                  <input id="event-info-end" readOnly disabled value={shiftedEnd ? formatSceneDate(shiftedEnd) : ""} />
                </span>
              </div>
            </div>
            <div className="event-info__shift">
              <Button
                type="button"
                variant="secondary"
                size={40}
                disabled={!start || start === event.startDate}
                onClick={() => {
                  setMessage(null);
                  setServerCheckedIn(null);
                  setConfirming(true);
                }}
              >
                날짜 옮기기
              </Button>
            </div>
          </>
        ) : (
          <div className="event-create__dates">
            <DateField
              label="시작일"
              id="event-info-start"
              value={start}
              onChange={(value) => {
                setMessage(null);
                // Moving the start past the end moves the whole period and keeps its length.
                if (end && value > end) setEnd(addDays(value, start ? days(start, end) - 1 : 0));
                setStart(value);
                setApart(null);
              }}
            />
            <DateField
              label="종료일"
              id="event-info-end"
              value={end}
              min={start}
              onChange={(value) => {
                setMessage(null);
                setEnd(value);
                setApart(null);
              }}
            />
          </div>
        )}
        {!shiftOnly && start && end ? (
          <EventDaysPicker
            id="event-info-days"
            days={apart ?? rangeDays(start, end)}
            onChange={(picked) => {
              const period = periodOf(picked);
              if (!period) return;
              setMessage(null);
              setStart(period.startDate);
              setEnd(period.endDate);
              setApart(period.dates);
            }}
          />
        ) : null}
        <div className="event-create__field">
          <label className="event-create__label" htmlFor="event-info-place">
            장소
          </label>
          <span className="event-create__control">
            <input
              id="event-info-place"
              value={place}
              maxLength={200}
              onChange={(changeEvent) => {
                setMessage(null);
                setPlace(changeEvent.target.value);
              }}
            />
          </span>
        </div>
        <div className="event-create__field">
          <label className="event-create__label" id="event-info-type-label" htmlFor="event-info-type">
            행사 종류
          </label>
          <span className="event-create__control">
            <Select
              id="event-info-type"
              aria-labelledby="event-info-type-label"
              className="event-create__select"
              value={type ?? ""}
              placeholder="고르지 않음"
              options={EVENT_TYPE_OPTIONS}
              // The generated questions name the kind's place, so it stays once an application is in.
              disabled={!mayUpdate || Boolean(form.data?.locked)}
              onChange={(value) => {
                setMessage(null);
                const next = value as EventType;
                // What the old kind started with follows the new one; what the operator chose stays (DEC-003).
                const before = eventKind(type);
                if (sameWords(words, before.words)) setWords(eventKind(next).words);
                if (daily === startsDaily(type)) setDaily(startsDaily(next));
                setType(next);
              }}
            />
          </span>
        </div>
        <div className="event-create__field">
          <label className="event-create__label" id="event-info-zone-label" htmlFor="event-info-zone">
            시간대
          </label>
          <span className="event-create__control">
            <Select
              id="event-info-zone"
              aria-labelledby="event-info-zone-label"
              className="event-create__select"
              value={zone}
              options={timeZoneOptions(zone, zoneAt)}
              disabled={!mayUpdate}
              onChange={(value) => {
                setMessage(null);
                setZone(value);
              }}
            />
          </span>
        </div>
        {checkInChoice ? (
          <div className="event-create__field">
            <label className="event-create__label" id="event-info-check-in-label" htmlFor="event-info-check-in">
              도착·귀가
            </label>
            <span className="event-create__control">
              <Select
                id="event-info-check-in"
                aria-labelledby="event-info-check-in-label"
                className="event-create__select"
                value={daily ? "daily" : "once"}
                options={CHECK_IN_OPTIONS}
                disabled={!mayUpdate}
                onChange={(value) => {
                  setMessage(null);
                  setDaily(value === "daily");
                }}
              />
            </span>
          </div>
        ) : null}
        <WordSelect
          id="event-info-cohort"
          label="나이 표기"
          value={words.cohort}
          options={COHORT_WORDS.map((key) => ({ value: key, label: cohortWordLabel(key) }))}
          // The 또래 question asks what this says, so it stays once an application is in (#1302).
          disabled={!mayUpdate || Boolean(form.data?.locked)}
          onChange={(cohort) => {
            setMessage(null);
            setWords((current) => ({ ...current, cohort: cohort as EventWordKeys["cohort"] }));
          }}
        />
        <WordSelect
          id="event-info-meeting"
          label="모임 칸"
          value={words.meeting}
          options={MEETING_WORDS.map((key) => ({ value: key, label: meetingWordLabel(key) }))}
          disabled={!mayUpdate}
          onChange={(meeting) => {
            setMessage(null);
            setWords((current) => ({ ...current, meeting: meeting as EventWordKeys["meeting"] }));
          }}
        />
        <WordSelect
          id="event-info-group"
          label="묶음 이름"
          value={words.group}
          options={GROUP_WORDS.map((key) => ({ value: key, label: groupWordLabel(key) }))}
          disabled={!mayUpdate}
          onChange={(group) => {
            setMessage(null);
            setWords((current) => ({ ...current, group: group as EventWordKeys["group"] }));
          }}
        />
        <EventOverviewFields
          idPrefix="event-info-overview"
          value={draft}
          budgetInvalid={budgetWrong}
          onChange={(next) => {
            setMessage(null);
            setBudgetWrong(false);
            setDraft(next);
          }}
        />
      </fieldset>
      {message ? (
        <p className={message.error ? "event-create__error" : "event-info__saved"} role={message.error ? "alert" : "status"}>
          {sentenceLines(message.text)}
        </p>
      ) : null}
      {mayUpdate ? (
        <div className="event-create__actions">
          <Button
            type="submit"
            variant="primary"
            size={40}
            loading={save.isPending || saveOverview.isPending}
            disabled={
              shiftOnly
                ? !nameChanged && !placeChanged && !typeChanged && !zoneChanged && !dailyChanged && !wordsChanged && !overviewChanged
                : !nameChanged && !periodChanged && !placeChanged && !typeChanged && !zoneChanged && !dailyChanged && !wordsChanged && !overviewChanged
            }
          >
            저장
          </Button>
        </div>
      ) : null}
      {confirming && event.startDate && event.endDate ? (
        <ConfirmDialog
          title="날짜 옮기기"
          dismiss="취소"
          dismissDisabled={shift.isPending}
          onClose={() => setConfirming(false)}
          actions={
            <DialogAction variant="primary" loading={shift.isPending} disabled={checkIns.isPending} onClick={() => shift.mutate()}>
              옮기기
            </DialogAction>
          }
        >
          <p className="event-info__move">
            {periodLabel(event.startDate, event.endDate)}
            <br />→ {periodLabel(start, shiftedEnd)}
          </p>
          <p className="event-info__saved">일정과 신청 답을 함께 옮기고 참가자에게 알려요.</p>
          <ResetLine returns={shiftReturns} checkedIn={checkedIn} />
        </ConfirmDialog>
      ) : null}
      {resetCount !== null ? (
        <ConfirmDialog
          title="행사 시작일 미루기"
          dismiss="취소"
          dismissDisabled={save.isPending}
          onClose={() => setResetCount(null)}
          actions={
            <DialogAction
              variant="danger"
              loading={save.isPending}
              onClick={() => save.mutate({ ...save.variables, confirmCheckInReset: true })}
            >
              저장
            </DialogAction>
          }
        >
          <ResetLine returns checkedIn={resetCount} />
        </ConfirmDialog>
      ) : null}
    </form>
  );
}

function WordSelect({
  id,
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="event-create__field">
      <label className="event-create__label" id={`${id}-label`} htmlFor={id}>
        {label}
      </label>
      <span className="event-create__control">
        <Select
          id={id}
          aria-labelledby={`${id}-label`}
          className="event-create__select"
          value={value}
          options={options}
          disabled={disabled}
          onChange={onChange}
        />
      </span>
    </div>
  );
}

/** DEC-111 §7 in one line: back to 준비 중, and how many check-ins are cancelled with it. */
function ResetLine({ returns, checkedIn }: { returns: boolean; checkedIn: number }) {
  const parts = [];
  if (returns) parts.push("행사 시작일이 미뤄져 준비 중으로 돌아가요.");
  if (checkedIn > 0) parts.push(`체크인 ${checkedIn}명을 취소해요.`);
  return parts.length > 0 ? <p className="event-info__saved">{sentenceLines(parts.join(" "))}</p> : null;
}

function sameWords(a: EventWordKeys, b: EventWordKeys): boolean {
  return a.cohort === b.cohort && a.meeting === b.meeting && a.group === b.group;
}

function toDraft(overview: EventOverview): OverviewDraft {
  return { purpose: overview.purpose ?? "", audience: overview.audience ?? "", budget: manWonText(overview.budgetWon) };
}
