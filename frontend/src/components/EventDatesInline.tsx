import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { getEvent, updateEvent, type EventDetail } from "../api/events";
import { getMyPermissions } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { Button } from "./Button";
import { DateField } from "./EventCreate";
import "./EventCreate.css";
import "./EventDatesInline.css";

/**
 * "행사 날짜" where a screen needs the period and the event has none (#1188): the start and last day
 * are picked right there and saved through the event PATCH, so the screen goes on without a trip to
 * 행사 설정. Without EVENT_UPDATE the screen's own line (`fallback`) shows instead.
 */
export function EventDatesInline({ eventId, fallback = null }: { eventId: string; fallback?: ReactNode }) {
  const event = useQuery({ queryKey: queryKeys.event(eventId), queryFn: () => getEvent(eventId) });
  if (!event.data) return null;
  return <DatesForm event={event.data} fallback={fallback} />;
}

function DatesForm({ event, fallback }: { event: EventDetail; fallback: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(event.eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(event.eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  const [start, setStart] = useState(event.startDate ?? "");
  const [end, setEnd] = useState(event.endDate ?? "");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => updateEvent(event.eventId, { startDate: start, endDate: end }),
    onSuccess: async (saved) => {
      queryClient.setQueryData(queryKeys.event(event.eventId), saved);
      // The form setup and the schedule follow a new period on the server.
      await queryClient.invalidateQueries({ predicate: (query) => query.queryKey.includes(event.eventId) });
    },
    onError: (caught) => {
      if (isApiError(caught, "FORBIDDEN")) setError("행사 정보를 고칠 권한이 없어요.");
      else if (isApiError(caught, "VALIDATION_FAILED")) setError("기간을 확인해 주세요.");
      else setError("저장하지 못했어요. 다시 시도해 주세요.");
    },
  });

  const mayUpdate =
    event.lifecycleStatus !== "ENDED" &&
    event.lifecycleStatus !== "ARCHIVED" &&
    (permissions.data?.effective.includes("EVENT_UPDATE") ?? false);
  if (!permissions.isSuccess) return null;
  if (!mayUpdate) return <>{fallback}</>;

  function submit(submitted: FormEvent<HTMLFormElement>) {
    submitted.preventDefault();
    setError("");
    if (!start || !end) {
      setError("기간을 넣어 주세요.");
      return;
    }
    save.mutate();
  }

  return (
    <form className="event-dates-inline" aria-label="행사 날짜" onSubmit={submit}>
      <div className="event-dates-inline__fields">
        <DateField
          label="시작일"
          id={`event-dates-start-${event.eventId}`}
          value={start}
          onChange={(value) => {
            setStart(value);
            if (value && (!end || end < value)) setEnd(value);
          }}
        />
        <DateField label="종료일" id={`event-dates-end-${event.eventId}`} value={end} min={start} onChange={setEnd} />
        <Button type="submit" variant="primary" size={40} loading={save.isPending}>
          날짜 저장
        </Button>
      </div>
      {error ? (
        <p className="event-create__error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
