import { useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { eventKind, ridesName } from "../api/eventKinds";
import { getRideHeadcounts, setRideLead, type HeadcountNumbers } from "../api/headcounts";
import { getMyPermissions } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import {
  DEFAULT_LANE,
  FLIGHT_CAPACITY_MAX,
  LANE_ORDER,
  RIDE_CAPACITY_MAX,
  RIDE_CHANGES_MAX,
  RIDE_NAME_MAX,
  RIDE_NOTE_MAX,
  RIDE_POINT_MAX,
  assignRides,
  createRide,
  deleteRide,
  getRideBoard,
  publishRides,
  reorderRides,
  rideConflicts,
  sameLane,
  updateRide,
  type Ride,
  type RideBoard,
  type RideChange,
  type RideFields,
  type RideKind,
  type RideLane,
  type RideLeg,
  type RideParticipant,
} from "../api/rides";
import { getMe } from "../api/session";
import { showsUnpublished } from "./boardPublication";
import { ApplicantDetailLink } from "./ApplicantLink";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EventScreen } from "./EventScreen";
import { eventContext } from "./eventFormat";
import type { DropTarget } from "./groupDrop";
import { AirplaneIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, PlusIcon } from "./Icon";
import { IconButton, IconButtonGroup, LeadingIconButton } from "./IconButton";
import { withJosa } from "./josa";
import { OperatorShell } from "./OperatorShell";
import { PersonName } from "./PersonName";
import { participantLabel } from "./participantLabel";
import { RetryButton } from "./RetryButton";
import {
  ANY,
  applyRideMove,
  applyRideResult,
  arrivalDays,
  EMPTY_RIDE_FILTERS,
  departureLabel,
  flightLine,
  genderCounts,
  laneKey,
  laneLabel,
  matchesName,
  matchesRideFilters,
  rideName,
  rideNoun,
  rideGroups,
  rideTone,
  seatsLeft,
  seatsShort,
  seatsText,
  transportOptions,
  unassignedLines,
  type RideFilters,
  type RideGroups,
  WANTS,
} from "./rideBoardView";
import { SegmentedControl } from "./SegmentedControl";
import { Select, type SelectOption } from "./Select";
import { useBoardNotice } from "./useBoardNotice";
import { useBoardDrag, type DragOver } from "./useBoardDrag";
import "./EventGroups.css";
import "./EventRooms.css";
import "./EventRides.css";
import { sentenceLines } from "./sentenceLines";
import { FilterSelect, NoticeToast, PageHead } from "./BoardParts";
import { blockedReason, commonFailure, count, poolTitle, publicationHint, type BoardWords, type Notice } from "./boardText";
import { useSay, useWords } from "./eventWordsContext";
import { nameSearchExample } from "../api/eventWords";

type Publishing = { unassigned: number | null; stale: boolean; notify: boolean };

/** The 인원 확인 numbers on the cards, while the vehicles fill up (DEC-176). */
const HEADCOUNTS_REFRESH_MS = 15_000;

const WORDS: BoardWords = { subject: "차량", board: "배정판" };

/**
 * 차량 (DEC-118, api.md "차량"). On a wide screen the 미배정 people are on the left and the vehicles stay beside them
 * (DEC-168); on a phone the vehicles come first. People are small name chips with the 성별 dot, grouped by 조 in both
 * places, so a whole 조 is picked or dragged at once. Picked people go with one press on a vehicle in the floating bar.
 * No one is put in past the capacity (DEC-166); publishing asks again only for people who chose 단체 이동 차량 and have
 * no vehicle. The drag (`useBoardDrag`), notices and confirm dialogs are the 숙소 screen's.
 *
 * 항공편 (DEC-134): the same board in lanes (갈 때·올 때 × 차량·항공편), one ride per person and lane. A 구간 switch shows
 * once more than one lane is in use. Only 비전트립·단기선교 get the 항공편/차량 and 갈 때/올 때 choice when adding; every
 * other event type adds a vehicle on the way there exactly as before. A flight card has the airplane icon, 편명 and
 * "ICN 10:30 → PNH 13:20"; times are as written on the ticket.
 *
 * 카풀 (DEC-170): people who chose 카풀 wait in their own group at the top of 미배정 with the 동네 they want to be picked
 * up in; drivers who offer seats are cars under 카풀 가능 차량, with their 동네 and seats. Seating is the same as on a bus.
 *
 * 인원 확인 (DEC-176): each vehicle names one of its riders as 담당 (saved at once, no publishing), and once published its
 * card shows how many are here and opens the list.
 */
export function EventRides() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <RidesBody event={event} spaceName={spaceName} />}</EventScreen>;
}

/** The default lane, or the first lane with a ride when the default one has none. */
function openingLane(board: RideBoard | undefined): RideLane {
  if (!board || board.rides.length > 0) return DEFAULT_LANE;
  return LANE_ORDER.find((item) => board.lanes.some((used) => sameLane(used, item) && used.rideCount > 0)) ?? DEFAULT_LANE;
}

function RidesBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  // A trip abroad (#1343): the kind names the feature 차량·항공편 and the board starts with flights in view.
  const title = ridesName(event.eventType);
  const flightTrip = eventKind(event.eventType).abroad;
  // `null` until chosen: a trip with flights only opens on its first lane with a ride instead of an empty 갈 때 차량.
  const [chosenLane, setLane] = useState<RideLane | null>(null);
  const opening = useQuery({
    queryKey: queryKeys.rideBoard(eventId, DEFAULT_LANE),
    queryFn: ({ signal }) => getRideBoard(eventId, DEFAULT_LANE, signal),
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
    enabled: chosenLane === null,
  });
  const lane = chosenLane ?? openingLane(opening.data);
  const board = useQuery({
    queryKey: queryKeys.rideBoard(eventId, lane),
    queryFn: ({ signal }) => getRideBoard(eventId, lane, signal),
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
    placeholderData: keepPreviousData,
    // Not after a failed opening read: both reads are the same 갈 때 차량 board then, so this one shows that failure
    // instead of asking again. Asking again flipped `opening` back to pending and this read off, over and over (차량-14).
    enabled: chosenLane !== null || opening.isSuccess,
  });
  const chooseLane = (next: RideLane) => setLane(next);
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    retry: false,
  });
  const effective = permissions.data?.effective ?? [];
  const context = eventContext(event);

  return (
    <OperatorShell title={title} spaceName={spaceName} eventName={event.name} eventHref={`/events/${eventId}`} framed>
      <div className="event-groups event-rooms event-rides">
        {board.data ? (
          <Board
            eventId={eventId}
            context={context}
            flightTrip={flightTrip}
            lane={lane}
            onLane={chooseLane}
            board={board.data}
            fetching={board.isFetching}
            mayWrite={effective.includes("RIDE_WRITE")}
            permissionsPending={permissions.isPending && Boolean(me.data?.userId)}
          />
        ) : (
          <>
            <PageHead label={flightTrip ? "차량·항공편 현황" : "차량 현황"} context={context} chip={null} primary={null} />
            {isApiError(board.error) && board.error.status === 403 ? (
              <p className="event-groups__blocked" role="note">
                {sentenceLines("차량 배정판을 볼 권한이 없어요. 행사 Owner에게 차량 권한을 요청해 주세요.")}
              </p>
            ) : board.isError ? (
              <div className="event-groups__inline-error">
                <p>차량 배정판을 불러오지 못했어요.</p>
                <RetryButton onClick={() => reloadQuery(board)}>다시 시도</RetryButton>
              </div>
            ) : (
              <p className="event-groups__muted">차량 배정판을 불러오는 중이에요.</p>
            )}
          </>
        )}
      </div>
    </OperatorShell>
  );
}

function Board({
  eventId,
  context,
  flightTrip,
  lane,
  onLane,
  board,
  fetching,
  mayWrite,
  permissionsPending,
}: {
  eventId: string;
  context: string;
  flightTrip: boolean;
  /** The lane asked for; `board.lane` is the lane of the data on screen (the previous one while the next loads). */
  lane: RideLane;
  onLane: (lane: RideLane) => void;
  board: RideBoard;
  fetching: boolean;
  mayWrite: boolean;
  permissionsPending: boolean;
}) {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<RideFilters>(EMPTY_RIDE_FILTERS);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useBoardNotice();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Ride | null>(null);
  const [deleting, setDeleting] = useState<Ride | null>(null);
  const [publishing, setPublishing] = useState<Publishing | null>(null);
  const [adding, setAdding] = useState(false);

  const blocked = blockedReason(WORDS, board.eventStatus, mayWrite, permissionsPending);
  const editable = !blocked && mayWrite;
  const here = board.lane;
  const flight = here.kind === "FLIGHT";
  const noun = rideNoun(here.kind);
  const people = board.participants;
  const byId = new Map(people.map((person) => [person.participantId, person]));
  const groups = rideGroups(board);
  const vehicles = board.rides.filter((ride) => !ride.carpool);
  const cars = board.rides.filter((ride) => ride.carpool);
  // A form from before the question has no 동네 at all; then nothing is said about it.
  const showArea = people.some((person) => person.carpoolArea !== null);
  const chosen = [...selected].filter((id) => byId.has(id));
  // Everyone flies: a flight lane has no 이동 수단 filter (DEC-134).
  const shownFilters = flight ? { ...filters, transport: ANY } : filters;
  const pool = people.filter((person) => matchesRideFilters(person, shownFilters));
  const inUse = (item: RideLane) => board.lanes.find((used) => sameLane(used, item));
  const lanes = LANE_ORDER.filter((item) => sameLane(item, lane) || (inUse(item)?.rideCount ?? 0) > 0);
  const kinds = new Set(board.lanes.filter((used) => used.rideCount > 0).map((used) => used.kind));
  const subject = kinds.has("FLIGHT") ? (kinds.has("VEHICLE") ? "차량·항공편" : "항공편") : "차량";

  const hereKey = queryKeys.rideBoard(eventId, here);
  const headcounts = useQuery({
    queryKey: queryKeys.rideHeadcounts(eventId),
    queryFn: ({ signal }) => getRideHeadcounts(eventId, signal),
    enabled: board.publication.lastPublishedAt !== null,
    refetchInterval: HEADCOUNTS_REFRESH_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });

  function reload() {
    return queryClient.invalidateQueries({ queryKey: queryKeys.rideBoard(eventId) });
  }

  function toggle(participantId: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(participantId)) next.delete(participantId);
      else next.add(participantId);
      return next;
    });
  }

  function selectAll(ids: string[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  /**
   * Runs a write, reads the board again, then shows the outcome so the message never runs ahead of the board.
   * With `moved` the board already shows the result (#1467, as in useRoomWrites): the last message stays until the new
   * one, the next move need not wait for the read, and a refused move goes back first.
   */
  async function write(action: () => Promise<string | Notice | null>, failure: (error: unknown) => string, moved?: RideChange[]) {
    setBusy(true);
    if (!moved) setNotice(null);
    let outcome: Notice | null = null;
    let before: RideBoard | undefined;
    try {
      if (moved) {
        // A read already on its way would put the old board back over the move.
        await queryClient.cancelQueries({ queryKey: hereKey });
        before = queryClient.getQueryData<RideBoard>(hereKey);
        queryClient.setQueryData<RideBoard>(hereKey, (current) => (current ? applyRideMove(current, moved) : current));
      }
      const done = await action();
      if (done) outcome = typeof done === "string" ? { tone: "success", text: done } : done;
      if (moved) {
        void reload();
        setNotice(outcome);
        setBusy(false);
        return;
      }
    } catch (error) {
      if (before) queryClient.setQueryData(hereKey, before);
      if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
      outcome = { tone: "error", text: commonFailure(WORDS, error) ?? failure(error) };
    }
    await reload();
    setNotice(outcome);
    setBusy(false);
  }

  /** Puts `ids` in `toRideId` (null takes them out) in one request. */
  function move(toRideId: string | null, ids: string[], label?: string) {
    const changes = ids
      .map((id) => byId.get(id))
      .filter((person): person is RideParticipant => Boolean(person) && person!.rideId !== toRideId && person!.participantId !== toRideId)
      .map((person) => ({ participantId: person.participantId, fromRideId: person.rideId, toRideId }));
    if (changes.length === 0) {
      setNotice({ tone: "info", text: toRideId === null ? "이미 미배정이에요." : `이미 그 ${noun}에 있어요.` });
      return;
    }
    if (changes.length > RIDE_CHANGES_MAX) {
      setNotice({ tone: "error", text: `한 번에 ${RIDE_CHANGES_MAX}명까지 옮길 수 있어요.` });
      return;
    }
    const toName = rideName(board.rides, toRideId);
    const to = board.rides.find((ride) => ride.rideId === toRideId);
    if (to && changes.length > seatsLeft(to)) {
      setNotice({ tone: "error", text: `${withJosa(to.name, "은/는")} ${seatsShort(seatsLeft(to))}.` });
      return;
    }
    void write(
      async () => {
        const result = await assignRides(eventId, changes, here);
        queryClient.setQueryData<RideBoard>(hereKey, (current) => (current ? applyRideResult(current, result) : current));
        setSelected(new Set());
        const who = label ?? `${result.changed}명`;
        return toRideId === null ? `${withJosa(who, "을/를")} 미배정으로 뺐어요.` : `${withJosa(who, "을/를")} ${toName}에 태웠어요.`;
      },
      (error) => {
        if (isApiError(error, "INVALID_STATE_TRANSITION")) return "신청을 취소한 사람이 있어 아무것도 저장하지 않았어요. 그 사람을 빼고 다시 보내 주세요.";
        const conflicts = rideConflicts(error);
        if (conflicts.length > 0) {
          const names = conflicts.map((item) => byId.get(item.participantId)).filter(Boolean).map((person) => participantLabel(person!));
          return `다른 운영자가 먼저 옮긴 사람이 있어 아무것도 저장하지 않았어요: ${names.join(", ")}. 최신 배정판을 불러왔으니 다시 보내 주세요.`;
        }
        if (isApiError(error, "CONFLICT") && error.extensions.reason === "OVER_CAPACITY") return `그사이 ${toName}에 자리가 부족해져 저장하지 않았어요. 최신 배정판을 불러왔어요.`;
        if (isApiError(error, "RESOURCE_NOT_FOUND")) return `그사이 지워진 ${noun}이 있어 저장하지 않았어요. 최신 배정판을 불러왔어요.`;
        return "옮기지 못했어요. 배정판을 다시 불러왔어요.";
      },
      changes,
    );
  }

  function saveRide(ride: Ride | null, fields: RideFields): Promise<boolean> {
    let ok = false;
    return write(
      async () => {
        if (ride) {
          await updateRide(eventId, ride.rideId, fields, ride.version);
          setEditing(null);
          ok = true;
          return `${withJosa(fields.name ?? ride.name, "을/를")} 고쳤어요.`;
        }
        const result = await createRide(eventId, fields);
        ok = true;
        if (!sameLane(result.ride, lane)) onLane({ leg: result.ride.leg, kind: result.ride.kind });
        return `${withJosa(result.ride.name, "을/를")} 만들었어요.`;
      },
      (error) => {
        const what = rideNoun(fields.kind ?? ride?.kind ?? here.kind);
        if (isApiError(error, "CONFLICT")) {
          if (error.extensions.reason === "RIDE_LIMIT") return flightTrip ? "차량과 항공편은 모두 합쳐 100개까지 만들 수 있어요." : "차량은 100대까지 만들 수 있어요.";
          return what === "항공편" ? "같은 방향에 같은 편명이 있어요." : "같은 이름의 차량이 있어요.";
        }
        if (isApiError(error, "CONCURRENT_MODIFICATION")) return `다른 운영자가 이 ${what}을 먼저 고쳐서 저장하지 않았어요. 최신 상태를 불러왔어요.`;
        if (isApiError(error, "VALIDATION_FAILED")) return `${what} 정보를 다시 확인해 주세요.`;
        return `${what}을 저장하지 못했어요.`;
      },
    ).then(() => ok);
  }

  function chooseLead(ride: Ride, participantId: string | null) {
    void write(
      async () => {
        await setRideLead(eventId, ride.rideId, participantId);
        const lead = participantId === null ? null : byId.get(participantId);
        return lead ? `${ride.name} 담당을 ${withJosa(participantLabel(lead), "으로/로")} 정했어요.` : `${ride.name} 담당을 없앴어요.`;
      },
      (error) => (isApiError(error, "CONFLICT", "RESOURCE_NOT_FOUND") ? `그사이 ${ride.name}에서 내린 사람이라 정하지 않았어요.` : "담당을 저장하지 못했어요."),
    );
  }

  function remove(ride: Ride) {
    void write(
      async () => {
        const result = await deleteRide(eventId, ride.rideId, ride.version);
        setDeleting(null);
        return result.unassignedCount > 0 ? `${withJosa(ride.name, "을/를")} 지웠어요. ${result.unassignedCount}명이 미배정이 됐어요.` : `${withJosa(ride.name, "을/를")} 지웠어요.`;
      },
      (error) => {
        setDeleting(null);
        return isApiError(error, "CONCURRENT_MODIFICATION") ? `다른 운영자가 이 ${noun}을 먼저 고쳐서 지우지 않았어요.` : `${noun}을 지우지 못했어요.`;
      },
    );
  }

  function shift(ride: Ride, by: -1 | 1) {
    const ids = vehicles.map((item) => item.rideId);
    const from = ids.indexOf(ride.rideId);
    const to = from + by;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    void write(
      async () => {
        await reorderRides(eventId, ids, here);
        return null;
      },
      () => "순서를 바꾸지 못했어요.",
    );
  }

  function publish(state: Publishing) {
    void write(
      async () => {
        try {
          const result = await publishRides(eventId, {
            expectedBoardVersion: board.boardVersion,
            confirmUnassigned: state.unassigned !== null,
            notify: state.notify,
          });
          setPublishing(null);
          if (result.result === "ALREADY_PUBLISHED") return { tone: "info", text: `참가자에게 보이는 ${subject} 배정과 같아서 새로 공개하지 않았어요.` };
          const parts = [`${subject}이 바뀐 사람 ${count(result.changedParticipantCount)}명`];
          if (result.unassignedCount > 0) parts.push(...unassignedLines(board.lanes, result.unassignedCount));
          parts.push(state.notify ? `알림 ${count(result.notifiedCount)}명` : "알림 보내지 않음");
          return `참가자에게 ${subject}을 공개했어요. ${parts.join(" · ")}`;
        } catch (error) {
          if (isApiError(error, "CONFIRMATION_REQUIRED")) {
            const raw = error.extensions.unassignedCount;
            setPublishing({ ...state, unassigned: typeof raw === "number" ? raw : board.publication.unassignedCount, stale: false });
            return null;
          }
          if (isApiError(error, "CONCURRENT_MODIFICATION")) {
            setPublishing({ ...state, unassigned: null, stale: true });
            return null;
          }
          setPublishing(null);
          throw error;
        }
      },
      () => "공개하지 못했어요. 배정판을 다시 불러왔어요.",
    );
  }

  function dropPeople(ids: string[], drop: DropTarget) {
    if (!editable || busy) return;
    move(drop.kind === "pool" ? null : drop.groupId, ids, ids.length === 1 && byId.has(ids[0]) ? participantLabel(byId.get(ids[0])!) : undefined);
  }

  const { drag, start, ghostRef } = useBoardDrag({ onDropPeople: dropPeople, onDropGroup: () => {}, onPage: () => {} });
  const over = drag?.over ?? null;
  const dragged = drag?.item.kind === "people" ? drag.item.ids : null;
  /** Someone dragged is on a vehicle, so 미배정 is a place to drop them. */
  const leaving = dragged?.some((id) => byId.get(id)?.rideId) ?? false;
  const incoming = (ids: string[], ride: Ride) => ids.filter((id) => id !== ride.rideId && byId.get(id)?.rideId !== ride.rideId).length;
  const overRide = over?.kind === "group" ? board.rides.find((ride) => ride.rideId === over.groupId) : undefined;
  const refused = dragged && overRide && incoming(dragged, overRide) > seatsLeft(overRide) ? seatsShort(seatsLeft(overRide)) : null;

  /** Drags one person or a 조; when all of them are picked, everyone picked comes along. */
  function startPeople(event: ReactPointerEvent<HTMLElement>, ids: string[], label: string) {
    if (!editable || busy) return;
    const all = ids.every((id) => selected.has(id)) ? chosen : ids;
    start(event, { kind: "people", ids: all, label: all.length === ids.length ? label : `${all.length}명` }, false);
  }

  const hint = publicationHint(board);
  const assignedNow = people.filter((person) => person.rideId !== null).length;
  const unassignedHere = inUse(here)?.unassignedCount ?? people.filter((person) => person.wantsRide && person.rideId === null).length;
  /** The add form's lane: the lane on screen once it has a ride; a flying trip with nothing here starts on a flight. */
  const addLane: RideLane = vehicles.length === 0 && flightTrip ? { leg: here.leg, kind: "FLIGHT" } : here;
  const suggested = (item: RideLane) => (item.kind === "FLIGHT" ? "" : `${(sameLane(item, here) ? vehicles.length : (inUse(item)?.rideCount ?? 0)) + 1}호차`);

  return (
    <>
      <PageHead
        label={flightTrip ? "차량·항공편 현황" : "차량 현황"}
        context={context}
        chip={
          <p className="event-groups__chip" aria-live="polite">
            배정 {count(assignedNow)} · 미배정 {count(unassignedHere)}
          </p>
        }
        primary={
          <Button
            type="button"
            variant="primary"
            size={40}
            disabled={!editable || busy}
            onClick={() => {
              setNotice(null);
              setPublishing({ unassigned: null, stale: false, notify: true });
            }}
          >
            참가자에게 공개
          </Button>
        }
      />
      {hint ? (
        <p className={`event-groups__hint${showsUnpublished(board.eventStatus, board.publication) ? " event-groups__hint--unpublished" : ""}`}>
          {hint}
        </p>
      ) : null}
      <p className="event-groups__visually-hidden" aria-live="polite">
        {fetching ? <span className="event-groups__fetching">최신 상태를 확인하는 중…</span> : null}
      </p>
      {blocked ? (
        <p className="event-groups__blocked" role="note">
          {sentenceLines(blocked)}
        </p>
      ) : null}
      <NoticeToast notice={notice} raised={editable && chosen.length > 0} onClose={() => setNotice(null)} />

      <div className="event-rides__columns">
        <section className="event-groups__board event-rides__board" aria-labelledby="rides-board-title" data-drag-scroll="">
          {lanes.length > 1 ? (
            <SegmentedControl
              className="event-rides__lanes"
              label="구간"
              options={lanes.map((item) => ({ value: laneKey(item), label: laneLabel(item) }))}
              value={laneKey(lane)}
              onChange={(value) => {
                const next = lanes.find((item) => laneKey(item) === value);
                if (!next) return;
                setSelected(new Set());
                setEditing(null);
                onLane(next);
              }}
            />
          ) : null}
          <div className="event-groups__board-head">
            <h2 id="rides-board-title" className="event-groups__range">
              {vehicles.length === 0
                ? `아직 ${withJosa(noun, "이/가")} 없어요`
                : `${here.leg === "RETURN" ? "올 때" : "갈 때"} · ${noun} ${vehicles.length}${flight ? "편" : "대"}`}
            </h2>
            <div className="event-groups__board-tools">
              {editable ? (
                <LeadingIconButton
                  icon={<PlusIcon />}
                  aria-label={flightTrip ? "차량·항공편 추가" : "차량 추가"}
                  disabled={busy}
                  aria-expanded={adding}
                  onClick={() => setAdding((open) => !open)}
                >
                  {flightTrip ? "차량·항공편 추가" : "차량 추가"}
                </LeadingIconButton>
              ) : null}
            </div>
          </div>
          {editable && adding ? (
            <RideForm
              idPrefix="ride-new"
              label={flightTrip ? "차량·항공편 추가" : "차량 추가"}
              initial={null}
              lane={addLane}
              choose={flightTrip}
              days={board.days}
              busy={busy}
              submitLabel="추가"
              suggestedName={suggested}
              onSubmit={(fields) => saveRide(null, fields)}
              onCancel={() => setAdding(false)}
            />
          ) : null}
          {vehicles.length === 0 ? (
            editable && !adding ? <p className="event-groups__muted">{flightTrip ? "+ 차량·항공편 추가로 만들어 주세요." : "+ 차량 추가로 차량을 만들어 주세요."}</p> : null
          ) : (
            <ol className="event-rides__grid">
              {vehicles.map((ride, index) => (
                <li key={ride.rideId}>
                  <RideCard
                    ride={ride}
                    board={board}
                    members={people.filter((person) => person.rideId === ride.rideId && matchesName(person, filters.q))}
                    riders={people.filter((person) => person.rideId === ride.rideId)}
                    headcount={headcounts.data?.find((item) => item.rideId === ride.rideId) ?? null}
                    eventId={eventId}
                    onLead={(participantId) => chooseLead(ride, participantId)}
                    groups={groups}
                    searching={filters.q.trim() !== ""}
                    first={index === 0}
                    last={index === vehicles.length - 1}
                    editable={editable}
                    busy={busy}
                    editing={editing?.rideId === ride.rideId ? editing : null}
                    selected={selected}
                    dragging={dragged !== null}
                    over={overRide?.rideId === ride.rideId ? (refused ? "no-room" : "ok") : null}
                    onToggle={toggle}
                    onToggleAll={selectAll}
                    onEdit={() => setEditing(ride)}
                    onEditCancel={() => setEditing(null)}
                    onSave={(fields) => saveRide(editing?.rideId === ride.rideId ? editing : ride, fields)}
                    onShift={(by) => shift(ride, by)}
                    onDelete={() => setDeleting(ride)}
                    onStart={startPeople}
                  />
                </li>
              ))}
            </ol>
          )}
          {cars.length > 0 ? (
            <section className="event-rides__cars" aria-labelledby="rides-cars-title">
              <h3 id="rides-cars-title" className="event-groups__subtitle">
                카풀 가능 차량
              </h3>
              <ul className="event-rides__grid">
                {cars.map((ride) => (
                  <li key={ride.rideId}>
                    <CarpoolCard
                      ride={ride}
                      members={people.filter((person) => person.rideId === ride.rideId && matchesName(person, filters.q))}
                      showArea={showArea}
                      editable={editable}
                      selected={selected}
                      dragging={dragged !== null}
                      over={overRide?.rideId === ride.rideId ? (refused ? "no-room" : "ok") : null}
                      onToggle={toggle}
                      onStart={startPeople}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </section>

        <section
          className={`event-groups__pool event-rides__pool${leaving ? ` event-groups__pool--target${over?.kind === "pool" ? " event-groups__pool--over" : ""}` : ""}`}
          aria-labelledby="rides-pool-title"
          data-drop="pool"
        >
          <div className="event-groups__pool-head">
            <h2 id="rides-pool-title" className="event-groups__pool-title">
              {poolTitle("unassigned")} <span className="event-groups__pool-count">{count(pool.length)}명</span>
            </h2>
            {editable && pool.length > 0 ? (
              <label className="event-groups__check-all">
                <input
                  type="checkbox"
                  checked={pool.every((person) => selected.has(person.participantId))}
                  onChange={(change) => selectAll(pool.map((person) => person.participantId), change.target.checked)}
                />
                전체 선택
              </label>
            ) : null}
          </div>
          <Filters filters={filters} board={board} flight={flight} onChange={setFilters} />
          {pool.length === 0 ? (
            <p className="event-groups__muted">{poolEmpty(shownFilters, people.length, flight)}</p>
          ) : (
            <PeopleGroups
              label={poolTitle("unassigned")}
              className="event-rides__pool-groups"
              carpool={{ showArea }}
              people={pool}
              groups={groups}
              showTotal={shownFilters.transport === WANTS || flight}
              showTransport={board.transportAsked && !flight && filters.transport !== WANTS}
              searching={filters.q.trim() !== ""}
              open
              editable={editable}
              selected={selected}
              onToggle={toggle}
              onToggleAll={selectAll}
              onStart={startPeople}
            />
          )}
          {board.withdrawn.length > 0 ? (
            <div className="event-groups__withdrawn">
              <h3 className="event-groups__subtitle">
                신청 취소 · {noun}에 남은 {board.withdrawn.length}명
              </h3>
              <ul className="event-groups__withdrawn-list" aria-label="신청 취소">
                {board.withdrawn.map((person) => (
                  <li key={person.participantId} className="event-groups__withdrawn-row">
                    <span>
                      {person.name}
                      <span className="event-groups__meta"> · {rideName(board.rides, person.rideId)}</span>
                    </span>
                    {editable && person.rideId !== null ? (
                      <Button
                        type="button"
                        variant="tertiary"
                        size={32}
                        disabled={busy}
                        onClick={() =>
                          void write(
                            async () => {
                              await assignRides(eventId, [{ participantId: person.participantId, fromRideId: person.rideId, toRideId: null }], here);
                              return `${withJosa(person.name, "을/를")} ${noun}에서 뺐어요.`;
                            },
                            () => "빼지 못했어요.",
                          )
                        }
                      >
                        미배정으로 빼기
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </div>

      {editable && chosen.length > 0 ? (
        <div className="event-groups__bar event-groups__bar--float" role="region" aria-label="고른 사람 옮기기">
          <p className="event-groups__bar-count">{chosen.length}명 골랐어요</p>
          {chosen.length === 1 ? <ApplicantDetailLink applicationId={byId.get(chosen[0])!.applicationId} label={participantLabel(byId.get(chosen[0])!)} /> : null}
          {board.rides.length > 0 ? (
            <div className="event-rides__targets" role="group" aria-label={`보낼 ${noun}`}>
              {(chosen.every((id) => byId.get(id)!.wantsCarpool) ? [...cars, ...vehicles] : [...vehicles, ...cars]).map((ride) => {
                const moving = incoming(chosen, ride);
                return (
                  <Button key={ride.rideId} type="button" variant="secondary" size={40} disabled={busy || moving === 0 || moving > seatsLeft(ride)} onClick={() => move(ride.rideId, chosen)}>
                    {ride.name} <span className="event-rides__seats">{ride.carpool && ride.meetingPoint ? `${ride.meetingPoint} ` : ""}{seatsText(ride)}</span>
                  </Button>
                );
              })}
            </div>
          ) : null}
          {chosen.some((id) => byId.get(id)?.rideId) ? (
            <Button type="button" variant="secondary" size={40} disabled={busy} onClick={() => move(null, chosen)}>
              미배정으로 빼기
            </Button>
          ) : null}
          <Button type="button" variant="tertiary" size={40} onClick={() => setSelected(new Set())}>
            선택 해제
          </Button>
        </div>
      ) : null}

      <p className="event-groups__visually-hidden" aria-live="assertive">
        {drag ? dragText(drag.item.label, over, board, noun) : ""}
      </p>
      {drag ? (
        <div className="event-groups__ghost" ref={ghostRef} aria-hidden="true">
          {refused ? `${drag.item.label} · ${refused}` : drag.item.label}
        </div>
      ) : null}

      {publishing ? (
        <PublishDialog
          board={board}
          subject={subject}
          state={publishing}
          busy={busy}
          onNotify={(notify) => setPublishing({ ...publishing, notify })}
          onCancel={() => setPublishing(null)}
          onConfirm={() => publish(publishing)}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={`${withJosa(deleting.name, "을/를")} 지울까요?`}
          onClose={() => setDeleting(null)}
          dismiss="취소"
          actions={
            <DialogAction variant="danger" loading={busy} onClick={() => remove(deleting)}>
              지우기
            </DialogAction>
          }
        >
          <p>
            {deleting.memberCount > 0 ? `탄 사람 ${deleting.memberCount}명은 미배정으로 돌려요.` : `아무도 없는 ${noun}이에요.`} 이미 공개한 {noun}은 다시 공개하기 전까지
            그대로 보여요.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function RideCard({
  eventId,
  ride,
  board,
  members,
  riders,
  headcount,
  onLead,
  groups,
  searching,
  first,
  last,
  editable,
  busy,
  editing,
  selected,
  dragging,
  over,
  onToggle,
  onToggleAll,
  onEdit,
  onEditCancel,
  onSave,
  onShift,
  onDelete,
  onStart,
}: {
  ride: Ride;
  board: RideBoard;
  eventId: string;
  /** The people on it that match the name search. */
  members: RideParticipant[];
  /** Everyone on it: the 담당 is one of them. */
  riders: RideParticipant[];
  /** Null until the vehicle is published with people in it. */
  headcount: HeadcountNumbers | null;
  onLead: (participantId: string | null) => void;
  groups: RideGroups;
  searching: boolean;
  first: boolean;
  last: boolean;
  editable: boolean;
  busy: boolean;
  editing: Ride | null;
  selected: ReadonlySet<string>;
  dragging: boolean;
  /** The dragged people are over this card: they fit or they do not (DEC-166). */
  over: "ok" | "no-room" | null;
  onToggle: (participantId: string) => void;
  onToggleAll: (ids: string[], on: boolean) => void;
  onEdit: () => void;
  onEditCancel: () => void;
  onSave: (fields: RideFields) => Promise<boolean>;
  onShift: (by: -1 | 1) => void;
  onDelete: () => void;
  onStart: StartPeople;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // 조가 있으면 조 줄만 보이고, 펼치면 이름이 보인다. 조가 없는 행사는 이름뿐이라 처음부터 펼친다.
  const [unfolded, setUnfolded] = useState<boolean | null>(null);
  const open = unfolded ?? !groups.any;
  const headingId = `ride-${ride.rideId}`;
  const full = ride.warnings.some((warning) => warning.code === "OVER_CAPACITY");
  const flight = ride.kind === "FLIGHT";
  const noun = rideNoun(ride.kind);
  const line = flight ? flightLine(ride, board.days) : [departureLabel(ride, board.days), ride.meetingPoint].filter(Boolean).join(" · ") || null;
  return (
    <article className={cardClass(full, dragging, over)} aria-labelledby={headingId} data-drop="group" data-group-id={ride.rideId}>
      <header className="event-groups__card-head">
        <div className="event-groups__card-title-row">
          {editable && members.length > 0 ? (
            <input
              type="checkbox"
              checked={members.every((person) => selected.has(person.participantId))}
              aria-label={`${ride.name} 전체 선택`}
              onChange={(change) => onToggleAll(members.map((person) => person.participantId), change.target.checked)}
            />
          ) : null}
          <h3 id={headingId} className="event-groups__card-title">
            {flight ? (
              <span className="event-rides__kind" role="img" aria-label="항공편">
                <AirplaneIcon size={16} />
              </span>
            ) : null}
            {ride.name}
          </h3>
          <span className={`event-groups__card-size${full ? " event-rooms__size--full" : ""}`}>
            {seatsText(ride)}명
          </span>
          <GenderCounts people={members} />
          {editable && !editing ? (
            <button type="button" className="event-groups__menu-button" aria-label={`${ride.name} ${noun} 메뉴`} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
              •••
            </button>
          ) : null}
        </div>
        {line ? <p className="event-rides__line">{line}</p> : null}
        {ride.driverNote ? <p className="event-rides__note">{ride.driverNote}</p> : null}
        {full ? <OverCapacity ride={ride} /> : null}
        {editing ? (
          <RideForm
            key={editing.version}
            idPrefix={headingId}
            label={`${ride.name} 수정하기`}
            initial={editing}
            lane={editing}
            choose={false}
            days={board.days}
            busy={busy}
            submitLabel="저장"
            onSubmit={onSave}
            onCancel={onEditCancel}
          />
        ) : null}
        {editable && menuOpen && !editing ? (
          <div className="event-groups__card-actions" role="group" aria-label={`${ride.name} ${noun} 관리`}>
            <Button
              type="button"
              variant="tertiary"
              size={32}
              disabled={busy}
              onClick={() => {
                setMenuOpen(false);
                onEdit();
              }}
            >
              수정하기
            </Button>
            <Button
              type="button"
              variant="danger-text"
              size={32}
              disabled={busy}
              aria-label={`${ride.name} 지우기`}
              onClick={() => {
                setMenuOpen(false);
                onDelete();
              }}
            >
              삭제
            </Button>
            <IconButtonGroup label={`${ride.name} 순서`} end>
              <IconButton variant="tertiary" label={`${ride.name} 앞으로`} icon={<ChevronLeftIcon />} disabled={busy || first} onClick={() => onShift(-1)} />
              <IconButton variant="tertiary" label={`${ride.name} 뒤로`} icon={<ChevronRightIcon />} disabled={busy || last} onClick={() => onShift(1)} />
            </IconButtonGroup>
          </div>
        ) : null}
      </header>
      <HeadcountRow
        to={`/events/${eventId}/rides/${ride.rideId}/headcount`}
        ride={ride}
        riders={riders}
        headcount={headcount}
        editable={editable}
        busy={busy}
        onLead={onLead}
      />
      {members.length > 0 ? (
        <>
          <PeopleGroups
            label={`${ride.name} 사람`}
            people={members}
            groups={groups}
            showTotal
            showTransport={false}
            searching={searching}
            open={open || searching}
            editable={editable}
            selected={selected}
            onToggle={onToggle}
            onToggleAll={onToggleAll}
            onStart={onStart}
          />
          {searching ? null : (
            <button type="button" className="event-rides__fold" aria-expanded={open} aria-label={`${ride.name} 이름 보기`} onClick={() => setUnfolded(!open)}>
              {open ? <ChevronUpIcon /> : <ChevronDownIcon />}
            </button>
          )}
        </>
      ) : null}
    </article>
  );
}

/** 담당 and 인원 확인 of one vehicle (DEC-176). Nothing while it has neither people nor a published count. */
function HeadcountRow({
  to,
  ride,
  riders,
  headcount,
  editable,
  busy,
  onLead,
}: {
  to: string;
  ride: Ride;
  riders: RideParticipant[];
  headcount: HeadcountNumbers | null;
  editable: boolean;
  busy: boolean;
  onLead: (participantId: string | null) => void;
}) {
  const lead = riders.find((person) => person.participantId === ride.leadParticipantId) ?? null;
  const choose = editable && riders.length > 0;
  const count = headcount && headcount.total > 0 ? headcount : null;
  if (!choose && !lead && !count) return null;
  return (
    <div className="event-rides__headcount">
      {choose ? (
        <span className="event-rides__lead">
          <span aria-hidden="true">담당</span>
          <Select
            className="event-rides__lead-select"
            aria-label={`${ride.name} 담당`}
            value={lead?.participantId ?? NOBODY}
            placeholder="정하기"
            disabled={busy}
            options={[
              ...(lead ? [{ value: "", label: "담당 없음" }] : []),
              ...riders.map((person) => ({ value: person.participantId, label: participantLabel(person) })),
            ]}
            onChange={(value) => {
              if (value !== (lead?.participantId ?? NOBODY)) onLead(value || null);
            }}
          />
        </span>
      ) : lead ? (
        <span className="event-rides__lead">
          담당 <b>{participantLabel(lead)}</b>
        </span>
      ) : null}
      {count ? (
        <Link
          className={`event-rides__count${count.present === count.total ? " event-rides__count--all" : ""}`}
          to={to}
          aria-label={`${ride.name} 인원 확인, ${count.total}명 중 ${count.present}명`}
        >
          인원 확인{" "}
          <b>
            {count.present}/{count.total}
          </b>
          <ChevronRightIcon />
        </Link>
      ) : null}
    </div>
  );
}

/** Not in the option list, so the select shows its placeholder. */
const NOBODY = "nobody";

/** A driver's car (DEC-170). The driver's answers decide its 동네 and seats, so there is nothing to edit here. */
function CarpoolCard({
  ride,
  members,
  showArea,
  editable,
  selected,
  dragging,
  over,
  onToggle,
  onStart,
}: {
  ride: Ride;
  members: RideParticipant[];
  showArea: boolean;
  editable: boolean;
  selected: ReadonlySet<string>;
  dragging: boolean;
  over: "ok" | "no-room" | null;
  onToggle: (participantId: string) => void;
  onStart: StartPeople;
}) {
  const headingId = `ride-${ride.rideId}`;
  const full = ride.warnings.some((warning) => warning.code === "OVER_CAPACITY");
  return (
    <article className={cardClass(full, dragging, over)} aria-labelledby={headingId} data-drop="group" data-group-id={ride.rideId}>
      <header className="event-groups__card-head">
        <div className="event-groups__card-title-row">
          <h4 id={headingId} className="event-groups__card-title">
            {ride.name}
          </h4>
          <span className={`event-groups__card-size${full ? " event-rooms__size--full" : ""}`}>{seatsText(ride)}명</span>
        </div>
        {ride.meetingPoint ? <p className="event-rides__line">{ride.meetingPoint}</p> : null}
        {ride.driverNote ? <p className="event-rides__note">{ride.driverNote}</p> : null}
        {full ? <OverCapacity ride={ride} /> : null}
      </header>
      {members.length > 0 ? (
        <PersonChips label={`${ride.name} 사람`} people={members} showTransport={false} showArea={showArea} editable={editable} selected={selected} onToggle={onToggle} onStart={onStart} />
      ) : null}
    </article>
  );
}

function cardClass(full: boolean, dragging: boolean, over: "ok" | "no-room" | null): string {
  return [
    "event-groups__card",
    "event-rooms__card",
    "event-rides__card",
    full ? "event-rooms__card--warned" : "",
    dragging ? "event-groups__card--target" : "",
    over === "no-room" ? "event-rooms__card--no-room" : over ? "event-groups__card--over" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function OverCapacity({ ride }: { ride: Ride }) {
  return (
    <ul className="event-rooms__warnings" aria-label={`${ride.name} 경고`}>
      <li className="event-rooms__warning event-rooms__warning--over_capacity">정원 {ride.capacity}명을 넘었어요</li>
    </ul>
  );
}

type StartPeople = (event: ReactPointerEvent<HTMLElement>, ids: string[], label: string) => void;

function GenderCounts({ people }: { people: RideParticipant[] }) {
  const counts = genderCounts(people);
  if (!counts) return null;
  return (
    <span className="event-rides__genders">
      <span className="event-rides__gender event-rides__gender--male">남 {counts.male}</span> <span className="event-rides__gender event-rides__gender--female">여 {counts.female}</span>
    </span>
  );
}

/** People by 조 (DEC-168): the 조 row picks and drags all of them, a name chip one. The same in 미배정 and on a card. */
function PeopleGroups({
  label,
  className,
  carpool,
  people,
  groups,
  showTotal,
  showTransport,
  searching,
  open,
  editable,
  selected,
  onToggle,
  onToggleAll,
  onStart,
}: {
  label: string;
  className?: string;
  /** In 미배정: people waiting for a 카풀 come first, in their own group (DEC-170). */
  carpool?: { showArea: boolean };
  people: RideParticipant[];
  groups: RideGroups;
  /** "3/8명" while a 조 is split. Off while a filter hides part of it. */
  showTotal: boolean;
  /** 이동 수단 on every chip; otherwise only on people who did not ask for a ride. */
  showTransport: boolean;
  searching: boolean;
  open: boolean;
  editable: boolean;
  selected: ReadonlySet<string>;
  onToggle: (participantId: string) => void;
  onToggleAll: (ids: string[], on: boolean) => void;
  onStart: StartPeople;
}) {
  const t = useSay();
  const waiting = carpool ? people.filter((person) => person.wantsCarpool) : [];
  const rest = carpool ? people.filter((person) => !person.wantsCarpool) : people;
  const chips = (list: RideParticipant[], area = false) => (
    <PersonChips people={list} showTransport={showTransport && !area} showArea={area && Boolean(carpool?.showArea)} editable={editable} selected={selected} onToggle={onToggle} onStart={onStart} />
  );
  const section = (key: string, name: string, list: RideParticipant[], size: string, body: ReactNode) => {
    const ids = list.map((person) => person.participantId);
    const head = (
      <>
        <span className="event-rides__group-name">{name}</span>
        <span className="event-groups__meta">{size}명</span>
        <GenderCounts people={list} />
      </>
    );
    return (
      <section key={key} className="event-rides__group" aria-label={name}>
        {editable ? (
          <label className="event-rides__group-head event-rides__group-head--pick" onPointerDown={(event) => onStart(event, ids, `${name} ${ids.length}명`)}>
            <input type="checkbox" checked={ids.every((id) => selected.has(id))} onChange={(change) => onToggleAll(ids, change.target.checked)} aria-label={`${name} ${ids.length}명 고르기`} />
            {head}
          </label>
        ) : (
          <div className="event-rides__group-head">{head}</div>
        )}
        {body}
      </section>
    );
  };
  return (
    <div className={`event-rides__groups${className ? ` ${className}` : ""}`} role="group" aria-label={label}>
      {waiting.length > 0 ? section("carpool", "카풀 희망", waiting, String(waiting.length), chips(waiting, true)) : null}
      {groups.any
        ? groups.split(rest).map((group) => {
            const partial = showTotal && !searching && group.groupId !== null && group.people.length < group.total;
            const size = `${group.people.length}${partial ? `/${group.total}` : ""}`;
            return section(group.groupId ?? "none", group.name ?? t`조 없음`, group.people, size, open ? chips(group.people) : null);
          })
        : open && rest.length > 0
          ? chips(rest)
          : null}
    </div>
  );
}

function PersonChips({
  label,
  people,
  showTransport,
  showArea,
  editable,
  selected,
  onToggle,
  onStart,
}: {
  label?: string;
  people: RideParticipant[];
  showTransport: boolean;
  /** The 동네 a 카풀 rider wants to be picked up in. */
  showArea: boolean;
  editable: boolean;
  selected: ReadonlySet<string>;
  onToggle: (participantId: string) => void;
  onStart: StartPeople;
}) {
  return (
    <ul className="event-rides__chips" aria-label={label}>
      {people.map((person) => (
        <li key={person.participantId}>
          <PersonChip
            person={person}
            showTransport={showTransport}
            showArea={showArea}
            editable={editable}
            checked={selected.has(person.participantId)}
            onToggle={() => onToggle(person.participantId)}
            onStart={onStart}
          />
        </li>
      ))}
    </ul>
  );
}

function PersonChip({
  person,
  showTransport,
  showArea,
  editable,
  checked,
  onToggle,
  onStart,
}: {
  person: RideParticipant;
  showTransport: boolean;
  showArea: boolean;
  editable: boolean;
  checked: boolean;
  onToggle: () => void;
  onStart: StartPeople;
}) {
  const label = participantLabel(person);
  const transport = !person.wantsRide ? (person.transport?.label ?? "이동 수단 없음") : showTransport ? person.transport?.label : null;
  const body = (
    <>
      <PersonName label={label} applicationId={editable ? null : person.applicationId} tone={rideTone(person)} genderLabel={person.gender?.label} mark={person.gender !== null} />
      {showArea && person.wantsCarpool ? <span className="event-groups__meta">{person.carpoolArea ?? "동네 없음"}</span> : null}
      {transport ? <span className={`event-rooms__tag${person.wantsRide ? "" : " event-rides__tag"}`}>{transport}</span> : null}
    </>
  );
  if (!editable) return <span className="event-rides__chip">{body}</span>;
  return (
    <label className={`event-rides__chip event-rides__chip--pick${checked ? " event-rides__chip--checked" : ""}`} onPointerDown={(event) => onStart(event, [person.participantId], label)}>
      <input type="checkbox" className="event-rides__chip-box" checked={checked} onChange={onToggle} aria-label={`${label} 고르기`} />
      {body}
    </label>
  );
}

function RideForm({
  idPrefix,
  label,
  initial,
  lane,
  choose,
  days,
  busy,
  submitLabel,
  suggestedName,
  onSubmit,
  onCancel,
}: {
  idPrefix: string;
  label: string;
  initial: Ride | null;
  /** The new ride's lane, or the edited ride's own. */
  lane: RideLane;
  /** 항공편/차량 and 갈 때/올 때 choices (비전트립·단기선교, DEC-134). Without them the form adds to `lane`. */
  choose: boolean;
  days: RideBoard["days"];
  busy: boolean;
  submitLabel: string;
  suggestedName?: (lane: RideLane) => string;
  onSubmit: (fields: RideFields) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [kind, setKind] = useState<RideKind>(lane.kind);
  const [leg, setLeg] = useState<RideLeg>(lane.leg);
  const [name, setName] = useState(initial?.name ?? suggestedName?.(lane) ?? "");
  const [named, setNamed] = useState(false);
  const [meetingPoint, setMeetingPoint] = useState(initial?.meetingPoint ?? "");
  const firstDay = days.length > 0 ? "1" : "";
  const lastDay = days.length > 0 ? String(days.length) : "";
  const edgeDay = lane.leg === "RETURN" ? lastDay : firstDay;
  const [day, setDay] = useState(initial?.departureDay ? String(initial.departureDay) : edgeDay);
  const [time, setTime] = useState(initial?.departureTime ?? "");
  const [arrivalPoint, setArrivalPoint] = useState(initial?.arrivalPoint ?? "");
  const [arrivalDay, setArrivalDay] = useState(initial?.arrivalDay ? String(initial.arrivalDay) : edgeDay);
  const [arrivalTime, setArrivalTime] = useState(initial?.arrivalTime ?? "");
  const [capacity, setCapacity] = useState(initial?.capacity != null ? String(initial.capacity) : "");
  const [note, setNote] = useState(initial?.driverNote ?? "");
  const [error, setError] = useState<string | null>(null);
  const flight = kind === "FLIGHT";
  const max = flight ? FLIGHT_CAPACITY_MAX : RIDE_CAPACITY_MAX;

  /** A new ride's suggested name and days follow the chosen lane until the operator types a name. */
  function pick(next: RideLane) {
    setKind(next.kind);
    setLeg(next.leg);
    if (!named) setName(suggestedName?.(next) ?? "");
    const edge = next.leg === "RETURN" ? lastDay : firstDay;
    setDay(edge);
    setArrivalDay(edge);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length === 0 || [...trimmed].length > RIDE_NAME_MAX) return setError(`${flight ? "편명" : "차량 이름"}은 1–${RIDE_NAME_MAX}자로 써 주세요.`);
    let size: number | null = null;
    if (capacity.trim()) {
      size = Number(capacity.trim());
      if (!Number.isInteger(size) || size < 1 || size > max) return setError(`${flight ? "좌석" : "정원"}은 1–${max} 사이 숫자로 써 주세요.`);
    }
    setError(null);
    const fields: RideFields = {
      name: trimmed,
      meetingPoint: meetingPoint.trim() || null,
      departureDay: day ? Number(day) : null,
      departureTime: time || null,
      capacity: size,
      driverNote: note.trim() || null,
    };
    if (flight) {
      fields.arrivalPoint = arrivalPoint.trim() || null;
      fields.arrivalDay = arrivalDay ? Number(arrivalDay) : null;
      fields.arrivalTime = arrivalTime || null;
    }
    if (!initial && (kind !== "VEHICLE" || leg !== "OUTBOUND")) {
      fields.kind = kind;
      fields.leg = leg;
    }
    void onSubmit(fields).then((ok) => {
      if (ok && !initial) onCancel?.();
    });
  }

  const optionsOf = (list: RideBoard["days"]): SelectOption[] => [
    { value: "", label: "정하지 않음" },
    ...list.map((item) => ({ value: String(item.day), label: `${item.day}일차 (${shortDate(item.date)})` })),
  ];
  const dayOptions = optionsOf(days);
  const arrivalDayOptions = optionsOf(arrivalDays(days));
  return (
    <form className="event-rooms__form event-rides__form" onSubmit={submit} aria-label={label} noValidate>
      {choose && !initial ? (
        <div className="event-rides__choices">
          <SegmentedControl
            label="종류"
            options={[
              { value: "FLIGHT", label: "항공편" },
              { value: "VEHICLE", label: "차량" },
            ]}
            value={kind}
            onChange={(next) => pick({ leg, kind: next })}
          />
          <SegmentedControl
            label="방향"
            options={[
              { value: "OUTBOUND", label: "갈 때" },
              { value: "RETURN", label: "올 때" },
            ]}
            value={leg}
            onChange={(next) => pick({ leg: next, kind })}
          />
        </div>
      ) : null}
      <label className="event-groups__field">
        <span className="event-groups__field-label">{flight ? "편명" : "차량 이름"}</span>
        <input
          id={`${idPrefix}-name`}
          className="event-groups__input"
          value={name}
          maxLength={RIDE_NAME_MAX}
          aria-required="true"
          onChange={(change) => {
            setNamed(true);
            setName(change.target.value);
          }}
        />
      </label>
      <label className="event-groups__field event-rooms__field--narrow">
        <span className="event-groups__field-label">{flight ? "좌석" : "정원"}</span>
        <input className="event-groups__input" inputMode="numeric" value={capacity} placeholder="없음" onChange={(change) => setCapacity(change.target.value)} />
      </label>
      {flight ? (
        <>
          <div className="event-rides__row">
            <label className="event-groups__field event-rides__airport">
              <span className="event-groups__field-label">출발 공항</span>
              <input className="event-groups__input" value={meetingPoint} maxLength={RIDE_POINT_MAX} onChange={(change) => setMeetingPoint(change.target.value)} />
            </label>
            {days.length > 0 ? (
              <label className="event-groups__field">
                <span className="event-groups__field-label">출발일</span>
                <Select className="event-groups__select" value={day} options={dayOptions} onChange={setDay} />
              </label>
            ) : null}
            <label className="event-groups__field event-rooms__field--narrow">
              <span className="event-groups__field-label">출발 시각</span>
              <input className="event-groups__input" type="time" value={time} onChange={(change) => setTime(change.target.value)} />
            </label>
          </div>
          <div className="event-rides__row">
            <label className="event-groups__field event-rides__airport">
              <span className="event-groups__field-label">도착 공항</span>
              <input className="event-groups__input" value={arrivalPoint} maxLength={RIDE_POINT_MAX} onChange={(change) => setArrivalPoint(change.target.value)} />
            </label>
            {days.length > 0 ? (
              <label className="event-groups__field">
                <span className="event-groups__field-label">도착일</span>
                <Select className="event-groups__select" value={arrivalDay} options={arrivalDayOptions} onChange={setArrivalDay} />
              </label>
            ) : null}
            <label className="event-groups__field event-rooms__field--narrow">
              <span className="event-groups__field-label">도착 시각</span>
              <input className="event-groups__input" type="time" value={arrivalTime} onChange={(change) => setArrivalTime(change.target.value)} />
            </label>
          </div>
        </>
      ) : (
        <>
          {days.length > 0 ? (
            <label className="event-groups__field">
              <span className="event-groups__field-label">출발일</span>
              <Select className="event-groups__select" value={day} options={dayOptions} onChange={setDay} />
            </label>
          ) : null}
          <label className="event-groups__field event-rooms__field--narrow">
            <span className="event-groups__field-label">출발 시각</span>
            <input className="event-groups__input" type="time" value={time} onChange={(change) => setTime(change.target.value)} />
          </label>
          <label className="event-groups__field event-rooms__field--wide">
            <span className="event-groups__field-label">탑승 장소 (참가자에게 보여요)</span>
            <input className="event-groups__input" value={meetingPoint} maxLength={RIDE_POINT_MAX} onChange={(change) => setMeetingPoint(change.target.value)} />
          </label>
        </>
      )}
      <label className="event-groups__field event-rooms__field--wide">
        <span className="event-groups__field-label">{flight ? "메모 (운영자에게만 보여요)" : "운행 메모 (운영자에게만 보여요)"}</span>
        <input className="event-groups__input" value={note} maxLength={RIDE_NOTE_MAX} onChange={(change) => setNote(change.target.value)} />
      </label>
      <div className="event-rooms__form-actions">
        <Button type="submit" variant="primary" size={32} disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="tertiary" size={32} onClick={onCancel}>
            취소
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="event-rooms__form-error" role="alert">
          {sentenceLines(error)}
        </p>
      ) : null}
    </form>
  );
}

function PublishDialog({
  board,
  subject,
  state,
  busy,
  onNotify,
  onCancel,
  onConfirm,
}: {
  board: RideBoard;
  /** 차량, 항공편 or 차량·항공편: what the board has (DEC-134). */
  subject: string;
  state: Publishing;
  busy: boolean;
  onNotify: (notify: boolean) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const publication = board.publication;
  const first = publication.lastPublishedAt === null;
  const unchanged = !first && !publication.hasUnpublishedChanges;
  const asking = state.unassigned !== null;
  const unassigned = state.unassigned ?? publication.unassignedCount;
  const warned = board.rides.filter((ride) => ride.warnings.length > 0).length;
  const vehicleOnly = subject === "차량";
  return (
    <ConfirmDialog
      title={asking ? (board.lanes.length > 1 ? "미배정을 두고 공개할까요?" : `미배정 ${count(unassigned)}명을 두고 공개할까요?`) : `참가자에게 ${subject}을 공개할까요?`}
      onClose={onCancel}
      scroll
      dismiss="취소"
      actions={
        <DialogAction variant="primary" loading={busy} onClick={onConfirm}>
          {asking ? "확인하고 공개" : "공개"}
        </DialogAction>
      }
    >
      {state.stale ? (
        <p className="event-groups__publish-stale" role="alert">
          {sentenceLines("그사이 배정판이 바뀌어 공개하지 않았어요. 최신 배정판을 불러왔으니 다시 확인해 주세요.")}
        </p>
      ) : null}
      {!asking ? (
        <p>
          {sentenceLines(
            vehicleOnly
              ? "참가자 홈에 자기 차량·탑승 장소·출발 시각이 보여요. 운행 메모는 보이지 않아요."
              : `참가자 홈에 자기 ${subject}과 출발·도착 시각이 보여요. 메모는 보이지 않아요.`,
          )}
        </p>
      ) : null}
      <div className="event-groups__publish-box">
        <p className="event-groups__publish-box-title">{first ? "처음 공개" : unchanged ? "바뀐 내용 없음" : "이번에 바뀌는 내용"}</p>
        <ul className="event-groups__publish-list" aria-label="공개되는 내용">
          <li>
            {subject}이 바뀌는 사람 {count(publication.changedParticipantCount)}명
          </li>
          <li>{vehicleOnly ? `바뀐 차량 ${count(publication.rideChanges)}대` : `바뀐 ${subject} ${count(publication.rideChanges)}개`}</li>
          {unassignedLines(board.lanes, unassigned).map((line) => (
            <li key={line}>{line}</li>
          ))}
          {warned > 0 ? <li>정원을 넘은 {vehicleOnly ? `차량 ${count(warned)}대` : `${rideNoun(board.lane.kind)} ${count(warned)}개`} (공개는 막지 않아요)</li> : null}
        </ul>
      </div>
      <label className="event-rooms__notify">
        <input type="checkbox" checked={state.notify} onChange={(change) => onNotify(change.target.checked)} />
        {first ? `${subject}이 정해진 참가자에게 알림 보내기` : `${subject}이 바뀐 참가자에게 알림 보내기`}
      </label>
    </ConfirmDialog>
  );
}

function Filters({ filters, board, flight, onChange }: { filters: RideFilters; board: RideBoard; flight: boolean; onChange: (filters: RideFilters) => void }) {
  const words = useWords();
  const active = filters.q !== "" || (!flight && filters.transport !== EMPTY_RIDE_FILTERS.transport);
  return (
    <div className="event-groups__filters" role="group" aria-label="참가자 거르기">
      <label className="event-groups__field event-groups__field--search">
        <span className="event-groups__field-label">{board.participants.some((person) => person.wantsCarpool) ? "이름·동네 검색" : "이름 검색"}</span>
        <input className="event-groups__input" type="search" value={filters.q} placeholder={nameSearchExample(words)} autoComplete="off" onChange={(change) => onChange({ ...filters, q: change.target.value })} />
      </label>
      {board.transportAsked && !flight ? (
        <FilterSelect label="이동 수단" value={filters.transport} options={transportOptions(board)} onChange={(transport) => onChange({ ...filters, transport })} />
      ) : null}
      {active ? (
        <Button type="button" variant="tertiary" size={40} onClick={() => onChange(EMPTY_RIDE_FILTERS)}>
          초기화
        </Button>
      ) : null}
    </div>
  );
}

function shortDate(iso: string): string {
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${Number(match[1])}/${Number(match[2])}` : iso;
}

function dragText(label: string, over: DragOver, board: RideBoard, noun: string): string {
  const what = `${withJosa(label, "을/를")} 옮기는 중`;
  if (!over) return `${what}. ${noun} 위에서 손을 떼세요. Esc를 누르면 취소돼요.`;
  if (over.kind === "pool") return `${what}. 여기에 놓으면 미배정이 돼요.`;
  if (over.kind === "group") return `${what}. ${rideName(board.rides, over.groupId)}에 태워요.`;
  return what;
}

function poolEmpty(filters: RideFilters, total: number, flight: boolean): string {
  if (total === 0) return "아직 신청한 참가자가 없어요.";
  if (filters.q === "" && (flight || filters.transport === WANTS)) return flight ? "모두 항공편에 태웠어요." : "차량이 필요한 사람을 모두 태웠어요.";
  return "조건에 맞는 참가자가 없어요.";
}
