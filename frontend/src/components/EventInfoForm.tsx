import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { updateEvent, type EventDetail, type UpdateEventInput } from "../api/events";
import { getMyPermissions } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { Button } from "./Button";
import { DateField } from "./EventCreate";
import "./EventCreate.css";
import "./EventInfoForm.css";

const DAY_MS = 24 * 60 * 60 * 1000;

function days(start: string, end: string): number {
  return Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1;
}

function addDays(iso: string, count: number): string {
  return new Date(Date.parse(iso) + count * DAY_MS).toISOString().slice(0, 10);
}

/**
 * 행사 정보: the period and place of an event that already exists (DEC-092, #252). An operator with
 * EVENT_UPDATE changes them; the form setup, its questions, and the schedule's meal slots follow on
 * the server. Once an application is in, the server refuses another period.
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
  const [start, setStart] = useState(event.startDate ?? "");
  const [end, setEnd] = useState(event.endDate ?? "");
  const [place, setPlace] = useState(event.place ?? "");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const periodChanged = start !== (event.startDate ?? "") || end !== (event.endDate ?? "");
  const placeChanged = place.trim() !== (event.place ?? "");
  const save = useMutation({
    mutationFn: (input: UpdateEventInput) => updateEvent(event.eventId, input),
    onSuccess: async (saved) => {
      queryClient.setQueryData(queryKeys.event(event.eventId), saved);
      setPlace(saved.place ?? "");
      setMessage({ text: "저장했어요.", error: false });
      // The form setup, its questions, and the schedule follow a new period on the server.
      await queryClient.invalidateQueries({ predicate: (query) => query.queryKey.includes(event.eventId) });
    },
    onError: (error) => {
      if (isApiError(error, "EVENT_PERIOD_LOCKED")) {
        setMessage({ text: "신청이 들어와서 기간을 바꿀 수 없어요.", error: true });
      } else if (isApiError(error, "VALIDATION_FAILED")) {
        const field = error.errors?.[0]?.field;
        if (field === "endDate" && start && end && days(start, end) > 10) {
          setMessage({ text: "신청서 설정은 10일까지 쓸 수 있어요.", error: true });
        } else if (field === "place") {
          setMessage({ text: "장소를 확인해 주세요.", error: true });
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

  function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (periodChanged && (!start || !end)) {
      setMessage({ text: "시작일과 종료일을 모두 넣어 주세요.", error: true });
      return;
    }
    const input: UpdateEventInput = {};
    if (periodChanged) {
      input.startDate = start;
      input.endDate = end;
    }
    if (placeChanged) input.place = place.trim() || null;
    setMessage(null);
    save.mutate(input);
  }

  if (readOnly) {
    return (
      <section className="event-info" aria-labelledby="event-info-title">
        <h3 id="event-info-title" className="event-info__title">
          행사 정보
        </h3>
        <dl className="event-info__values">
          <div>
            <dt>시작일</dt>
            <dd>{event.startDate || "-"}</dd>
          </div>
          <div>
            <dt>종료일</dt>
            <dd>{event.endDate || "-"}</dd>
          </div>
          <div>
            <dt>장소</dt>
            <dd>{event.place || "-"}</dd>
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
            }}
          />
        </div>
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
      </fieldset>
      {message ? (
        <p className={message.error ? "event-create__error" : "event-info__saved"} role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      ) : null}
      {mayUpdate ? (
        <div className="event-create__actions">
          <Button type="submit" variant="primary" size={40} loading={save.isPending} disabled={!periodChanged && !placeChanged}>
            저장
          </Button>
        </div>
      ) : null}
    </form>
  );
}
