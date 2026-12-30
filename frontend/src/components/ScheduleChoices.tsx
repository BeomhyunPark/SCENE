import { useState, type CSSProperties, type FocusEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { josa } from "../api/eventWords";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import type { ScheduleBoard, ScheduleItem } from "../api/schedule";
import {
  CHOICE_CAPACITY_MAX,
  CHOICE_PLACE_MAX,
  CHOICE_SPEAKER_MAX,
  CHOICE_TITLE_MAX,
  CHOICES_MAX,
  getChoicePeople,
  newChoice,
  openScheduleChoices,
  placeChoicePerson,
  remindUnpicked,
  type ChoicePerson,
  type CountedChoice,
  type ScheduleChoices,
} from "../api/scheduleChoices";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EventScreen } from "./EventScreen";
import { ScheduleShell } from "./EventSchedule";
import { ChevronRightIcon, CloseIcon, PlusIcon } from "./Icon";
import { RetryButton } from "./RetryButton";
import { itemTime, useScheduleBoard, useScheduleWrite, writeBlocked } from "./scheduleAccess";
import { Select } from "./Select";
import { sentenceLines } from "./sentenceLines";
import { Switch } from "./Switch";
import { useScheduleChoices } from "./useScheduleChoices";
import { useWideTimetable } from "./useWideTimetable";
import "./EventGroups.css";
import "./EventSchedule.css";
import "./ScheduleChoices.css";

/**
 * 선택 특강 (DEC-189): `/events/{eventId}/schedule/{itemId}/choices`. What participants pick from inside one
 * schedule item. The day and time are the item's; here are only the names, speakers, places and seats, and who
 * picked what. 신청 받기 opens and closes it.
 */
export function ScheduleChoicesScreen() {
  const { eventId = "", itemId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <Framed event={event} spaceName={spaceName} itemId={itemId} />}</EventScreen>;
}

function Framed({ event, spaceName, itemId }: { event: EventDetail; spaceName?: string; itemId: string }) {
  const board = useScheduleBoard(event.eventId);
  const item = board.data?.items.find((entry) => entry.itemId === itemId);
  const back = `/events/${event.eventId}/schedule`;
  let body;
  if (board.data && item) {
    body = <Choices key={itemId} eventId={event.eventId} board={board.data} item={item} />;
  } else if (board.data) {
    body = (
      <div className="event-schedule__empty">
        <p>이 일정을 찾을 수 없어요.</p>
        <Link className="event-schedule__link scene-press scene-press--text" to={back}>
          일정표로 돌아가기
        </Link>
      </div>
    );
  } else if (board.isError) {
    body = <LoadFailure onRetry={() => reloadQuery(board)} />;
  } else {
    body = <Loading />;
  }
  return (
    <ScheduleShell event={event} spaceName={spaceName} title="선택 특강" back={item ? `${back}?day=${item.day}` : back}>
      {body}
    </ScheduleShell>
  );
}

const Loading = () => <p className="event-groups__muted">선택 특강을 불러오는 중이에요.</p>;

function LoadFailure({ onRetry }: { onRetry: () => unknown }) {
  return (
    <div className="event-groups__inline-error">
      <p>선택 특강을 불러오지 못했어요.</p>
      <RetryButton onClick={onRetry}>다시 시도</RetryButton>
    </div>
  );
}

function Choices({ eventId, board, item }: { eventId: string; board: ScheduleBoard; item: ScheduleItem }) {
  const wide = useWideTimetable("(min-width: 768px)");
  const { mayWrite, pending } = useScheduleWrite(eventId);
  const editable = !pending && writeBlocked(board, mayWrite, pending) === null;
  const { query, choices, change, remove, editing, keep, error, unsaved, retry } = useScheduleChoices(eventId, item.itemId);
  const [asking, setAsking] = useState(false);
  const [notify, setNotify] = useState(true);
  /** The choice whose people are on screen; "" for those without a pick. */
  const [listed, setListed] = useState<string | null>(null);
  const [removing, setRemoving] = useState<CountedChoice | null>(null);
  /** A row just added: its name takes the focus. */
  const [added, setAdded] = useState<string | null>(null);

  const opening = useMutation({
    mutationFn: ({ open, tell }: { open: boolean; tell: boolean }) => openScheduleChoices(eventId, item.itemId, open, tell),
    onSuccess: keep,
    onError: () => reloadQuery(query),
    onSettled: () => setAsking(false),
  });
  const remind = useMutation({ mutationFn: () => remindUnpicked(eventId, item.itemId), onError: () => reloadQuery(query) });

  if (!query.data) return query.isError ? <LoadFailure onRetry={() => reloadQuery(query)} /> : <Loading />;
  const stored = query.data;

  const patch = (choiceId: string, next: Partial<CountedChoice>) => change((list) => list.map((choice) => (choice.choiceId === choiceId ? { ...choice, ...next } : choice)));
  function add() {
    const choice = newChoice(choices.at(-1)?.capacity);
    setAdded(choice.choiceId);
    change((list) => [...list, choice]);
  }
  function leave(event: FocusEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) editing(false);
  }
  const picks = stored.choices.reduce((sum, choice) => sum + choice.picked, 0);
  const failed = error ?? (opening.isError ? "바꾸지 못했어요. 다시 시도해 주세요." : remind.isError ? "알림을 보내지 못했어요. 다시 시도해 주세요." : null);

  return (
    <div className="choices">
      <div className="choices__head">
        <div>
          <h2 className="choices__title">{item.title}</h2>
          <p className="choices__when">{`${board.days.find((entry) => entry.day === item.day)?.dayLabel ?? ""} ${itemTime(item)}`.trim()}</p>
        </div>
        {stored.choices.length === 0 ? null : stored.started ? (
          <span className="choices__closed">신청 마감</span>
        ) : editable ? (
          <Switch label="신청 받기" checked={stored.open} pending={opening.isPending} onChange={(open) => (open ? setAsking(true) : opening.mutate({ open: false, tell: false }))} />
        ) : null}
      </div>
      {failed ? (
        <div className="event-groups__notice event-groups__notice--error" role="alert">
          {sentenceLines(failed)}
          {unsaved ? (
            <RetryButton size={32} onClick={retry}>
              다시 시도
            </RetryButton>
          ) : null}
        </div>
      ) : null}
      {choices.length === 0 && !editable ? <p className="event-groups__muted">아직 특강이 없어요.</p> : null}
      {choices.length > 0 || editable ? (
        <div className="choices__box" onFocus={() => editing(true)} onBlur={leave}>
          {wide && choices.length > 0 ? (
            <div className="choices__row choices__row--labels" aria-hidden="true">
              <span>특강</span>
              <span>강사</span>
              <span>장소</span>
              <span className="choices__number">정원</span>
              <span className="choices__number">신청</span>
            </div>
          ) : null}
          <ul className="choices__list" aria-label="특강">
            {choices.map((choice) => {
              const name = choice.title || "새 특강";
              const full = choice.capacity > 0 && choice.picked >= choice.capacity;
              return (
                <li key={choice.choiceId} className="choices__row">
                  {editable ? (
                    <>
                      <input className="choices__cell choices__name" aria-label={`${name} 이름`} placeholder="특강 이름" maxLength={CHOICE_TITLE_MAX} value={choice.title} autoFocus={choice.choiceId === added} onChange={(event) => patch(choice.choiceId, { title: event.target.value })} />
                      <input className="choices__cell choices__speaker" aria-label={`${name} 강사`} placeholder="강사" maxLength={CHOICE_SPEAKER_MAX} value={choice.speaker ?? ""} onChange={(event) => patch(choice.choiceId, { speaker: event.target.value || null })} />
                      <input className="choices__cell choices__place" aria-label={`${name} 장소`} placeholder="장소" maxLength={CHOICE_PLACE_MAX} value={choice.place ?? ""} onChange={(event) => patch(choice.choiceId, { place: event.target.value || null })} />
                      <span className="choices__number choices__seats">
                        <input
                          className="choices__cell"
                          aria-label={`${name} 정원`}
                          inputMode="numeric"
                          style={{ "--digits": Math.max(2, String(choice.capacity || "").length) } as CSSProperties}
                          value={choice.capacity || ""}
                          onChange={(event) => patch(choice.choiceId, { capacity: Math.min(CHOICE_CAPACITY_MAX, Number(event.target.value.replace(/\D/g, ""))) })}
                        />
                        명
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="choices__name">{choice.title}</span>
                      <span className="choices__speaker">{choice.speaker}</span>
                      <span className="choices__place">{choice.place}</span>
                      <span className="choices__number choices__seats">{choice.capacity}명</span>
                    </>
                  )}
                  <span className="choices__number choices__picked">
                    {full ? <span className="choices__full">마감</span> : null}
                    <button type="button" className="choices__people scene-press scene-press--quiet" aria-label={`${name} 신청한 사람 ${choice.picked}명`} onClick={() => setListed(choice.choiceId)}>
                      {choice.picked}명
                      <ChevronRightIcon size={16} />
                    </button>
                    {editable ? (
                      <button type="button" className="choices__remove scene-press scene-press--quiet" aria-label={`${name} 지우기`} onClick={() => (choice.picked > 0 ? setRemoving(choice) : remove(choice.choiceId, false))}>
                        <CloseIcon size={16} />
                      </button>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
          {editable && choices.length < CHOICES_MAX ? (
            <button type="button" className="choices__add scene-press scene-press--row" onClick={add}>
              <PlusIcon size={16} />
              특강 추가
            </button>
          ) : null}
        </div>
      ) : null}
      {(stored.open || picks > 0) && stored.unpicked > 0 ? (
        <div className="choices__rest">
          <button type="button" className="choices__people choices__people--rest scene-press scene-press--quiet" onClick={() => setListed("")}>
            아직 고르지 않은 사람 {stored.unpicked}명
            <ChevronRightIcon size={16} />
          </button>
          {editable && stored.open && stored.published ? (
            remind.isSuccess ? (
              <span className="choices__sent" role="status">
                {remind.data.notifiedCount}명에게 알림을 보냈어요.
              </span>
            ) : (
              <Button type="button" variant="secondary" size={32} disabled={remind.isPending} onClick={() => remind.mutate()}>
                알림 보내기
              </Button>
            )
          ) : null}
        </div>
      ) : null}
      {asking ? (
        <ConfirmDialog
          title="신청을 받을까요?"
          dismiss="취소"
          onClose={() => setAsking(false)}
          actions={
            <DialogAction variant="primary" disabled={opening.isPending} onClick={() => opening.mutate({ open: true, tell: stored.published && notify })}>
              신청 받기
            </DialogAction>
          }
        >
          {stored.published ? (
            <label className="event-schedule__check">
              <input type="checkbox" checked={notify} onChange={(event) => setNotify(event.target.checked)} />
              <span>참가자에게 알림 보내기</span>
            </label>
          ) : (
            <p>일정표를 공개하면 참가자가 고를 수 있어요.</p>
          )}
        </ConfirmDialog>
      ) : null}
      {removing ? (
        <ConfirmDialog
          title={`${josa(removing.title || "특강", "을")} 지울까요?`}
          dismiss="취소"
          onClose={() => setRemoving(null)}
          actions={
            <DialogAction
              variant="danger"
              onClick={() => {
                remove(removing.choiceId, true);
                setRemoving(null);
              }}
            >
              지우기
            </DialogAction>
          }
        >
          <p>신청한 {removing.picked}명은 다시 골라야 해요.</p>
        </ConfirmDialog>
      ) : null}
      {listed !== null ? (
        <PeopleDialog eventId={eventId} itemId={item.itemId} choices={stored.choices} choiceId={listed || null} editable={editable} onChanged={keep} onClose={() => setListed(null)} />
      ) : null}
    </div>
  );
}

type Listing = {
  choices: CountedChoice[];
  /** Null: the people who have not picked. */
  choiceId: string | null;
  editable: boolean;
};

/** Who picked one choice, or who has not picked. The operator can put a person somewhere else. */
function PeopleDialog({ eventId, itemId, onChanged, onClose, ...listing }: Listing & { eventId: string; itemId: string; onChanged: (next: ScheduleChoices) => Promise<void>; onClose: () => void }) {
  const queryClient = useQueryClient();
  const key = queryKeys.scheduleChoicePeople(eventId, itemId);
  // Read again each time it opens: people pick meanwhile.
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => getChoicePeople(eventId, itemId, signal), gcTime: 0 });
  const place = useMutation({
    mutationFn: ({ participantId, to }: { participantId: string; to: string | null }) => placeChoicePerson(eventId, itemId, participantId, to),
    onSuccess: (next, { participantId, to }) => {
      queryClient.setQueryData<{ people: ChoicePerson[] }>(key, (now) => now && { people: now.people.map((person) => (person.participantId === participantId ? { ...person, choiceId: to } : person)) });
      return onChanged(next);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.scheduleChoices(eventId, itemId) }),
  });
  const choice = listing.choices.find((one) => one.choiceId === listing.choiceId);
  return (
    <ConfirmDialog title={choice ? choice.title : "아직 고르지 않은 사람"} dismiss="닫기" scroll sheet onClose={onClose}>
      {choice ? <p className="choices__dialog-sub">{[`${choice.picked}/${choice.capacity}명`, choice.speaker, choice.place].filter(Boolean).join(" · ")}</p> : null}
      {place.isError ? <p role="alert">{isApiError(place.error, "CHOICE_FULL") ? "자리가 없어요." : "옮기지 못했어요."}</p> : null}
      {query.data ? (
        <Persons {...listing} people={query.data.people} onPlace={(participantId, to) => place.mutate({ participantId, to })} />
      ) : query.isError ? (
        <p role="alert">{isApiError(query.error, "FORBIDDEN") ? "참가자를 볼 권한이 없어요." : "명단을 불러오지 못했어요."}</p>
      ) : (
        <p className="choices__dialog-sub">불러오는 중이에요.</p>
      )}
    </ConfirmDialog>
  );
}

function Persons({ people, choices, choiceId, editable, onPlace }: Listing & { people: ChoicePerson[]; onPlace: (participantId: string, to: string | null) => void }) {
  // People stay in the list they were opened in, so the next name does not jump under the finger.
  const [shown] = useState(() => new Set(people.filter((person) => person.choiceId === choiceId).map((person) => person.participantId)));
  const options = [
    ...(choiceId ? [{ value: "", label: "고르지 않음" }] : []),
    ...choices.map((one) => ({ value: one.choiceId, label: one.title, disabled: one.picked >= one.capacity && one.choiceId !== choiceId })),
  ];
  if (shown.size === 0) return <p className="choices__dialog-sub">아직 없어요.</p>;
  return (
    <ul className="choices__persons">
      {people
        .filter((person) => shown.has(person.participantId))
        .map((person) => (
          <li key={person.participantId}>
            <span>
              {person.name}
              {person.cohort ? <span className="choices__cohort">{person.cohort}</span> : null}
            </span>
            {editable ? (
              <Select className="choices__select" aria-label={`${person.name} 특강`} value={person.choiceId ?? ""} options={options} placeholder="특강 고르기" onChange={(to) => onPlace(person.participantId, to || null)} />
            ) : null}
          </li>
        ))}
    </ul>
  );
}
