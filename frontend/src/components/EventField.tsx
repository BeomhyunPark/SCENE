import { useEffect, useRef, useState } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useParams } from "react-router";
import searchIcon from "../assets/icon-search.svg";
import {
  CANCEL_REASON_MAX,
  getCheckInSummary,
  listAllCheckInRoster,
  listCheckInRoster,
  ROSTER_QUERY_MAX,
  type BatchCheckInResult,
  type BatchDepartureResult,
  type CancelResult,
  type CheckInResult,
  type CheckInSummary,
  type DepartureCancelResult,
  type DepartureResult,
  type RosterItem,
} from "../api/checkIns";
import { isApiError } from "../api/errors";
import type { EventDetail, LifecycleStatus } from "../api/events";
import { getPublishedGroups, type PublishedGroups } from "../api/groups";
import { getMyPermissions } from "../api/operators";
import { pollQuery, reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { ApplicantLink } from "./ApplicantLink";
import { Button } from "./Button";
import { ButtonLink } from "./ButtonLink";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { FieldScan } from "./EventFieldScan";
import { preloadQrScanner } from "./qrCamera";
import { useFieldRefresh } from "./fieldRefresh";
import { buildGroupStats, pendingFor, publishedGroupNames } from "./fieldGroupStats";
import { FieldGroups } from "./FieldGroups";
import { deskRoomText, roomNoticeSuffix } from "../api/deskRoom";
import { checkInRecord, departureWhen } from "./fieldCheckInRecord";
import { BatchPickupDialog, PickupDialog } from "./FieldPickup";
import { FieldRosterRow, RowAction, StatusChip } from "./FieldRosterRow";
import { EventScreen } from "./EventScreen";
import { eventContext, formatPublishedAt, readAtLabel } from "./eventFormat";
import { OperatorShell } from "./OperatorShell";
import { pickJosa } from "./josa";
import { participantLabel } from "./participantLabel";
import {
  isEventBlocked,
  useCheckInQueue,
  type ActionDelivery,
  type CheckInAction,
  type PendingRequest,
  type Settled,
} from "./useCheckInQueue";
import { monthDay } from "./taskMonth";
import { useWideField } from "./useWideField";
import "./EventField.css";
import {
  asksPickup,
  expectedWhen,
  FIELD_STATE_LABELS,
  fieldCounts,
  fieldState,
  leavingWhen,
  type DeskMode,
  type FieldCounts,
} from "./fieldState";
import type { ItemPage } from "../api/types";
import { RetryButton } from "./RetryButton";
import { LoadMoreButton } from "./LoadMoreButton";
import { sentenceLines } from "./sentenceLines";

const PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 250;

/** The three states of fieldState.ts, plus 전체; in 떠남 (#964) 떠날 예정 and 떠남. */
type Filter = "all" | "absent" | "expected" | "arrived" | "due" | "departed";
type View = "all" | "groups";
type Notice = { tone: "success" | "info" | "error"; text: string };

/**
 * 현장 운영 (#285): arrival check-in by name or phone last 4 (DEC-071). Reads need EVENT_READ; check-in
 * and cancel need CHECKIN_WRITE and an ACTIVE event within its days (#901, the summary's `dateBlock`).
 * ALREADY_CHECKED_IN·ALREADY_CANCELLED read as notices, not errors. "QR 스캔" opens the rear camera (#286, EventFieldScan); it is blocked for the same reasons as
 * check-in. Requests go through useCheckInQueue (#287): one Idempotency-Key per action, short automatic
 * retries, then "확인 안 됨" with "다시 시도"; offline is shown, and coming back online resends and reloads.
 * A request whose result is unknown is never shown as done. "조별" (#288) groups the roster by the latest
 * published 조 편성 (DEC-072), not the working board; the QR result and the 전체 rows name that group too.
 * The summary and the roster on screen are read again every 10 seconds while the page is visible; the
 * "확인 HH:MM" chip in the head shows when they were read and reads at once when tapped (#408, fieldRefresh.ts).
 * Layout (#468): the phone follows Figma OM01 Field Home (622:7), one column of search, one status line and
 * participant cards; from 1024px it follows TL01 (620:7), the queue on the left and the picked participant
 * on the right, where the QR scanner also opens. Each row shows the room (G5 #460). The 도착 예정 split by the
 * next meal (E4 #456) was taken off this screen by the user (2026-11-25): it shows how many have come, no more.
 * The server still sends `arrival`. Copy is a draft.
 */
export function EventField() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>{(event, spaceName) => <FieldBody event={event} spaceName={spaceName} />}</EventScreen>
  );
}

function FieldBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const queryClient = useQueryClient();
  const eventId = event.eventId;
  const eventHref = `/events/${eventId}`;
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<View>("all");
  /** 도착 or 떠남 (#964, DEC-117): one switch for the QR scan and the row buttons, so a repeat arrival scan never records a departure. */
  const [mode, setMode] = useState<DeskMode>("arrival");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cancelling, setCancelling] = useState<RosterItem | null>(null);
  /** 떠남 on 성경학교·캠프 (#1229, DEC-133): the person whose 데려간 사람 is being asked. */
  const [picking, setPicking] = useState<RosterItem | null>(null);
  const pickup = asksPickup(event.eventType);
  const [scanning, setScanning] = useState(false);
  /** 여러 명 (DEC-135): the roster's select mode and the people picked in it, by id. */
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Map<string, RosterItem>>(new Map());
  const [pickingMany, setPickingMany] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const wide = useWideField();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(search.trim()), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const summary = useQuery({
    queryKey: queryKeys.checkInSummary(eventId),
    queryFn: ({ signal }) => getCheckInSummary(eventId, signal),
  });
  const roster = useInfiniteQuery({
    queryKey: queryKeys.checkInRoster(eventId, { q, filter, mode }),
    queryFn: ({ pageParam, signal }) =>
      filter === "absent"
        ? listAbsent(eventId, q, signal)
        : listCheckInRoster(
            eventId,
            {
              q: q || undefined,
              // 떠남 lists only people who arrived: nobody else can leave.
              checkedIn: filter === "arrived" || mode === "departure" ? true : undefined,
              arrival: filter === "expected" ? "COMING" : undefined,
              departure: filter === "due" ? "DUE" : filter === "departed" ? "DEPARTED" : undefined,
              page: pageParam,
              size: PAGE_SIZE,
            },
            signal,
          ),
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    getNextPageParam: (last) => (last.page.number + 1 < last.page.totalPages ? last.page.number + 1 : undefined),
  });
  const published = useQuery({
    queryKey: queryKeys.publishedGroups(eventId),
    queryFn: ({ signal }) => getPublishedGroups(eventId, signal),
  });
  const rosterAll = useQuery({
    queryKey: queryKeys.checkInRosterAll(eventId),
    queryFn: ({ signal }) => listAllCheckInRoster(eventId, signal),
    enabled: view === "groups" && Boolean(published.data?.publishedAt),
    placeholderData: keepPreviousData,
  });
  const groupNames = published.data?.publishedAt ? publishedGroupNames(published.data) : null;
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    retry: false,
  });

  const status: LifecycleStatus = summary.data?.eventStatus ?? event.lifecycleStatus;
  const mayWrite = permissions.data?.effective.includes("CHECKIN_WRITE") ?? false;
  const blocked = blockedReason(status, summary.data ?? null, mayWrite, permissions.isPending);
  const scanOpen = scanning && !blocked && mayWrite;

  // Fetch the QR decoder while online, so "QR 스캔" still opens after the connection drops (#671).
  useEffect(() => {
    if (mayWrite) preloadQrScanner().catch(() => {});
  }, [mayWrite]);

  // Leaving the tab closes the scanner, so the camera does not stay on in the background.
  useEffect(() => {
    if (!scanOpen) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") setScanning(false);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [scanOpen]);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.checkIns(eventId) });
  }

  function searchInstead() {
    if (view === "all") {
      searchRef.current?.focus();
      return;
    }
    setView("all");
    // The search box mounts with the 전체 view, after this render.
    window.setTimeout(() => searchRef.current?.focus(), 0);
  }

  function onFailure(error: unknown, name: string) {
    if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
    }
    setNotice({ tone: "error", text: failureCopy(error, name) });
    refresh();
  }

  function report(action: CheckInAction, delivery: ActionDelivery) {
    if (delivery.kind === "refused") {
      onFailure(delivery.error, actionName(action));
      if (isEventBlocked(delivery.error)) setScanning(false);
      return;
    }
    setNotice(deliveryNotice(action, delivery));
  }

  const queue = useCheckInQueue(eventId, {
    onChanged: refresh,
    onReconnected: (settled) => {
      refresh();
      void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
      if (settled.length === 1) report(settled[0].action, settled[0].delivery);
      else setNotice(reconnectNotice(settled));
    },
  });
  const pendingByTarget = new Map(queue.pending.map((item) => [item.target, item]));
  const [cancelBusy, setCancelBusy] = useState(false);
  /** The last check-in cancelled here; the scanner frees that participant's QR (#792). */
  const [cancelledNow, setCancelledNow] = useState<{ participantId: string; seq: number } | null>(null);

  /** `pickedUpBy` is the dialog's answer; without it a 성경학교·캠프 departure asks first (#1229). */
  function checkIn(item: RosterItem, pickedUpBy?: string) {
    if (mode === "departure" && pickup && pickedUpBy === undefined) {
      setPicking(item);
      return;
    }
    const name = participantLabel(item);
    const action: CheckInAction =
      mode === "departure"
        ? { kind: "depart", mode: "MANUAL", participantId: item.participantId, name, pickedUpBy: pickedUpBy || undefined }
        : { kind: "check-in", mode: "MANUAL", participantId: item.participantId, name };
    setNotice(null);
    void queue.submit(action).then((delivery) => report(action, delivery));
  }

  function cancel(item: RosterItem, reason: string) {
    const name = participantLabel(item);
    const departureId = item.departure?.departureId;
    const action: CheckInAction =
      mode === "departure" && departureId
        ? { kind: "cancel-departure", departureId, participantId: item.participantId, name, reason }
        : { kind: "cancel", checkInId: item.checkIn!.checkInId, participantId: item.participantId, name, reason };
    setNotice(null);
    setCancelBusy(true);
    void queue.submit(action).then((delivery) => {
      setCancelBusy(false);
      setCancelling(null);
      if (delivery.kind === "done" && action.kind === "cancel") setCancelledNow((prev) => ({ participantId: item.participantId, seq: (prev?.seq ?? 0) + 1 }));
      report(action, delivery);
    });
  }

  function togglePick(item: RosterItem) {
    setPicked((current) => {
      const next = new Map(current);
      if (next.has(item.participantId)) next.delete(item.participantId);
      else next.set(item.participantId, item);
      return next;
    });
  }

  /** "조 전체"·"모두": picks every pickable person given, or drops them all when all are picked already. */
  function pickMany(list: RosterItem[]) {
    const candidates = list.filter((item) => pickable(item, mode));
    setPicked((current) => {
      const next = new Map(current);
      const all = candidates.length > 0 && candidates.every((item) => next.has(item.participantId));
      for (const item of candidates) {
        if (all) next.delete(item.participantId);
        else next.set(item.participantId, item);
      }
      return next;
    });
  }

  function closeSelect() {
    setSelecting(false);
    setPicked(new Map());
  }

  /** "n명 도착"·"n명 떠남" (DEC-135): one request for everyone picked; 성경학교·캠프 떠남 asks 데려간 사람 once. */
  function recordPicked(pickedUpBy?: string) {
    const people = [...picked.values()];
    if (people.length === 0) return;
    if (mode === "departure" && pickup && pickedUpBy === undefined) {
      setPickingMany(true);
      return;
    }
    const participantIds = people.map((item) => item.participantId);
    const names = people.map(participantLabel);
    const action: CheckInAction =
      mode === "departure"
        ? { kind: "depart-batch", mode: "MANUAL", participantIds, names, pickedUpBy: pickedUpBy || undefined }
        : { kind: "check-in-batch", mode: "MANUAL", participantIds, names };
    setNotice(null);
    setBatchBusy(true);
    void queue.submit(action).then((delivery) => {
      setBatchBusy(false);
      if (delivery.kind === "done") closeSelect();
      report(action, delivery);
    });
  }

  function retry(request: PendingRequest) {
    setNotice(null);
    void queue.retry(request.target)?.then((delivery) => report(request.action, delivery));
  }

  const groupsReadable = view === "groups" && Boolean(published.data?.publishedAt);
  const listQuery = groupsReadable ? rosterAll : view === "all" ? roster : null;
  const { refreshNow, refreshing } = useFieldRefresh({
    online: queue.online,
    paused: queue.pending.some((request) => request.phase === "sending"),
    rosterHeld: searchFocused || cancelling !== null || picking !== null || pickingMany || scanOpen,
    readSummary: () => pollQuery(summary),
    readRoster: () => {
      if (groupsReadable) return pollQuery(rosterAll);
      if (view === "groups") return pollQuery(published);
      // A "더 보기" load in flight is not cut off; the next read picks the new page up.
      if (roster.isFetchingNextPage) return Promise.resolve();
      return pollQuery(roster);
    },
  });
  const readAt = lastReadAt(summary.dataUpdatedAt, listQuery?.dataUpdatedAt);

  const items = roster.data?.pages.flatMap((page) => page.items) ?? [];
  const total = roster.data?.pages[0]?.page.totalItems ?? 0;
  // 한 날짜("2027년 1월 24일")는 줄이 바뀌어도 가운데서 꺾이지 않게 붙여 둔다.
  const context = [spaceName ?? "", eventContext(event).replace(/(\d+년) (\d+월) (\d+일)/g, "$1\u00a0$2\u00a0$3")]
    .filter(Boolean)
    .join(" · ");

  // TL01 (desktop): the card picked in the queue, else the first one on screen.
  const queueItems = groupsReadable ? (rosterAll.data ?? []) : items;
  const selected = wide
    ? (queueItems.find((item) => item.participantId === selectedId) ?? queueItems[0] ?? null)
    : null;
  const selectedRequest = selected ? pendingFor(selected, pendingByTarget) : undefined;
  const selectItem = wide ? (item: RosterItem) => setSelectedId(item.participantId) : undefined;

  const selectOn = selecting && mayWrite && !blocked;
  const selectPick = selectOn
    ? {
        of: (item: RosterItem) => ({
          checked: picked.has(item.participantId),
          disabled: !pickable(item, mode),
          onToggle: () => togglePick(item),
        }),
        onMany: pickMany,
      }
    : undefined;

  const scanner = scanOpen ? (
    <FieldScan
      key={mode}
      mode={mode}
      pickup={mode === "departure" && pickup}
      submit={queue.submit}
      cancelled={cancelledNow}
      groupOf={groupNames ? (participantId) => groupNames.get(participantId) ?? null : undefined}
      onClose={() => setScanning(false)}
      onSearchInstead={() => {
        setScanning(false);
        searchInstead();
      }}
      onEventBlocked={(error) => {
        setScanning(false);
        onFailure(error, "");
      }}
    />
  ) : null;

  return (
    <OperatorShell
      title="현장 운영"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={eventHref}
      framed
    >
      <div className="event-field">
        {/* OM01 622:12·622:13 and the "확인 14:50" chip (622:10): the time of the last read, tap to read now (#408). */}
        <header className="event-field__head">
          <div className="event-field__titles">
            {context ? <p className="event-field__context">{context}</p> : null}
          </div>
          {/* 전날 인쇄본 (J11 #960): the one entry to the print sheets. */}
          <ButtonLink variant="secondary" size={32} to={`${eventHref}/print`}>
            인쇄본
          </ButtonLink>
          <button
            type="button"
            className="event-field__read"
            aria-label="새로 고침"
            aria-describedby="field-read-at"
            aria-busy={refreshing || undefined}
            title="10초마다 새로 읽어요"
            disabled={!queue.online}
            onClick={() => void refreshNow()}
          >
            <span aria-hidden="true">{readAt ? readAtLabel(readAt) : "–"}</span>
          </button>
          <p className="event-field__sr-only" id="field-read-at">
            {readAt ? readAtLabel(readAt) : "아직 읽지 못했어요"}
          </p>
        </header>

        {blocked ? (
          <p className="event-field__blocked" id="field-blocked" role="note">
            {sentenceLines(blocked)}
          </p>
        ) : null}

        <div className="event-field__view-bar">
          {/* 보기 전환 (#288): Venture view tabs (Contact List 20:3612 "List · Kanban"), as P13 has no slot. */}
          <div className="event-field__views" role="group" aria-label="현황 보기">
            {(
              [
                ["all", "전체 명단"],
                ["groups", "조별 명단"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="event-field__view scene-press scene-press--quiet"
                aria-pressed={view === value}
                onClick={() => setView(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="event-field__view-end">
          {/* 도착 · 떠남 (#964): no Figma frame; the same view-tab shape. */}
          <div className="event-field__views" role="group" aria-label="체크">
            {(
              [
                ["arrival", "도착"],
                ["departure", "떠남"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="event-field__view scene-press scene-press--quiet"
                aria-pressed={mode === value}
                onClick={() => {
                  if (mode === value) return;
                  setMode(value);
                  setFilter("all");
                  setNotice(null);
                  setPicked(new Map());
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {/* 여러 명 (DEC-135): no Figma frame; the same view-tab shape, alone. */}
          {mayWrite && !blocked ? (
            <button
              type="button"
              className="event-field__view event-field__select scene-press scene-press--quiet"
              aria-pressed={selecting}
              onClick={() => (selecting ? closeSelect() : setSelecting(true))}
            >
              선택
            </button>
          ) : null}
          </div>
        </div>

        <div className={wide ? "event-field__layout event-field__layout--wide" : "event-field__layout"}>
          <div className="event-field__queue">
            {/* OM01 Quick Search (622:14); the QR scanner (#286) beside it takes the Filter Trigger shape of the
                SCENE DS Data Toolbar (ZFajaGIQ3VneNqkncKYXbJ 33:28·173:7736), as P13 has no slot. */}
            <div className="event-field__tools">
              {view === "all" ? (
                <div className="event-field__search">
                  <label className="event-field__sr-only" htmlFor="field-search">
                    이름 또는 전화 끝 4자리
                  </label>
                  <img className="event-field__search-icon" src={searchIcon} alt="" width={20} height={20} />
                  <input
                    id="field-search"
                    ref={searchRef}
                    className="event-field__search-input"
                    type="search"
                    value={search}
                    maxLength={ROSTER_QUERY_MAX}
                    autoComplete="off"
                    enterKeyHint="search"
                    placeholder="이름 또는 전화 끝 4자리"
                    onChange={(change) => setSearch(change.target.value)}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setSearchFocused(false)}
                  />
                </div>
              ) : null}
              <button
                type="button"
                className="event-field__scan-open"
                aria-expanded={scanOpen}
                aria-describedby={blocked ? "field-blocked" : undefined}
                disabled={Boolean(blocked) || !mayWrite}
                onClick={() => {
                  setNotice(null);
                  setScanning((open) => !open);
                }}
              >
                <QrIcon />
                QR 스캔
              </button>
            </div>

            {/* TL01 filter chips (620:19) carry the 체크인 현황 counts (2026-11-26), so the numbers are said once; the
                count (620:17) shows only for a search. 조별 shows the same chips, not pressable, so both views read alike (#522). */}
            <div className="event-field__controls">
              {view === "all" ? (
                <div className="event-field__filters" role="group" aria-label="체크인 상태로 보기">
                  {visibleFilters(summary.data ? deskCounts(summary.data) : null, filter, mode).map(([value, label]) => {
                    const counts = summary.data ? deskCounts(summary.data) : null;
                    const amount = counts ? (mode === "departure" && value === "all" ? counts.arrived : counts[value]) : null;
                    const number = amount === null ? null : amount.toLocaleString("ko-KR");
                    return (
                      <button
                        key={value}
                        type="button"
                        className="event-field__filter scene-press scene-press--chip"
                        aria-pressed={filter === value}
                        aria-label={number === null ? label : `${label} ${number}명`}
                        onClick={() => setFilter(value)}
                      >
                        {label}
                        {number === null ? null : <span className="event-field__filter-count"> {number}</span>}
                      </button>
                    );
                  })}
                  <SummaryState summary={summary} />
                  {roster.data && items.length > 0 && q !== "" ? (
                    <span className="event-field__count-text" aria-live="polite">
                      {total.toLocaleString("ko-KR")}명
                    </span>
                  ) : null}
                </div>
              ) : (
                <section className="event-field__filters" aria-label="체크인 현황">
                  {summary.data ? (
                    <FieldCountChips counts={fieldCounts(summary.data)} />
                  ) : (
                    <SummaryState summary={summary} />
                  )}
                </section>
              )}
            </div>

            <div className="event-field__notice-slot" aria-live="polite">
              {notice ? (
                <p
                  className={`event-field__notice event-field__notice--${notice.tone}`}
                  role={notice.tone === "error" ? "alert" : "status"}
                >
                  {sentenceLines(notice.text)}
                </p>
              ) : null}
            </div>

            {/* OM01 Connection Status (622:42) and OM10 (622:241): offline and requests not confirmed (#287). */}
            {!queue.online || queue.pending.length > 0 ? (
              <div className="event-field__connection">
                {!queue.online ? (
                  <p className="event-field__offline" role="status">
                    <span className="event-field__connection-chip">오프라인</span>
                    {sentenceLines("오프라인이에요. 연결되면 확인 안 된 요청을 다시 보내고 현황을 새로 불러올게요.")}
                  </p>
                ) : null}
                {queue.pending.length > 0 ? (
                  <PendingList pending={queue.pending} online={queue.online} onRetry={retry} />
                ) : null}
              </div>
            ) : null}

            {wide ? null : scanner}

            {view === "groups" ? (
              <GroupsSection
                published={published}
                rosterAll={rosterAll}
                pendingByTarget={pendingByTarget}
                disabled={Boolean(blocked)}
                mode={mode}
                onCheckIn={(item) => checkIn(item)}
                onCancel={setCancelling}
                onRetry={retry}
                selectedId={selected?.participantId ?? null}
                onSelect={selectItem}
                pick={selectPick}
              />
            ) : (
              <>
                {roster.isPending ? <p className="event-field__muted">명단을 불러오는 중이에요.</p> : null}
                {roster.isError ? (
                  <div className="event-field__inline-error">
                    <p>명단을 불러오지 못했어요.</p>
                    <RetryButton onClick={() => reloadQuery(roster)} size={32}>
                      다시 시도
                    </RetryButton>
                  </div>
                ) : null}
                {roster.data && items.length === 0 ? <p className="event-field__muted">{emptyCopy(q, filter, mode)}</p> : null}
                {items.length > 0 ? (
                  <ul className="event-field__list" aria-label="체크인 명단">
                    {items.map((item) => {
                      const request = pendingFor(item, pendingByTarget);
                      return (
                        <FieldRosterRow
                          key={item.participantId}
                          item={item}
                          note={groupNames ? (groupNames.get(item.participantId) ?? "조 없음") : undefined}
                          disabled={Boolean(blocked)}
                          request={request}
                          onCheckIn={() => checkIn(item)}
                          onCancel={() => setCancelling(item)}
                          onRetry={() => request && retry(request)}
                          selected={wide && !selectPick ? selected?.participantId === item.participantId : undefined}
                          onSelect={selectItem && !selectPick ? () => selectItem(item) : undefined}
                          mode={mode}
                          pick={selectPick ? selectPick.of(item) : undefined}
                        />
                      );
                    })}
                  </ul>
                ) : null}
                {roster.hasNextPage ? (
                  <LoadMoreButton loading={roster.isFetchingNextPage} onClick={() => void roster.fetchNextPage()} />
                ) : null}
              </>
            )}

            {selectOn ? (
              <div className="event-field__pick-bar" role="group" aria-label="여러 명 기록">
                <span className="event-field__pick-count" aria-live="polite">
                  {picked.size.toLocaleString("ko-KR")}명
                </span>
                {view === "all" ? (
                  <Button type="button" variant="tertiary" size={40} onClick={() => pickMany(items)}>
                    모두
                  </Button>
                ) : null}
                <Button type="button" variant="secondary" size={40} onClick={closeSelect}>
                  닫기
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size={40}
                  disabled={picked.size === 0}
                  loading={batchBusy}
                  onClick={() => recordPicked()}
                >
                  {`${picked.size.toLocaleString("ko-KR")}명 ${mode === "departure" ? "떠남" : "도착"}`}
                </Button>
              </div>
            ) : null}
          </div>

          {wide ? (
            <div className="event-field__side">
              {scanner ??
                (selected ? (
                  <SelectedDetail
                    item={selected}
                    group={groupNames ? (groupNames.get(selected.participantId) ?? "조 없음") : null}
                    request={selectedRequest}
                    mode={mode}
                    disabled={Boolean(blocked)}
                    onCheckIn={() => checkIn(selected)}
                    pickup={pickup}
                    onCancel={() => setCancelling(selected)}
                    onRetry={() => selectedRequest && retry(selectedRequest)}
                  />
                ) : null)}
            </div>
          ) : null}
        </div>
      </div>

      {cancelling?.checkIn ? (
        <CancelDialog
          item={cancelling}
          departure={mode === "departure" && Boolean(cancelling.departure?.departureId)}
          busy={cancelBusy}
          onClose={() => {
            if (!cancelBusy) setCancelling(null);
          }}
          onConfirm={(reason) => cancel(cancelling, reason)}
        />
      ) : null}
      {pickingMany ? (
        <BatchPickupDialog
          count={picked.size}
          onClose={() => setPickingMany(false)}
          onConfirm={(pickedUpBy) => {
            setPickingMany(false);
            recordPicked(pickedUpBy);
          }}
        />
      ) : null}
      {picking ? (
        <PickupDialog
          item={picking}
          onClose={() => setPicking(null)}
          onConfirm={(pickedUpBy) => {
            setPicking(null);
            checkIn(picking, pickedUpBy);
          }}
        />
      ) : null}
    </OperatorShell>
  );
}

/**
 * TL01 Participant Detail Panel (620:56), desktop only: the picked card in large type with its check-in
 * record and the main button for it (the row's is a quiet text button). Figma's 참가 유형·신청 상태 and "확인 보류" have no data or API
 * here, so they are left out.
 */
function SelectedDetail({
  item,
  group,
  request,
  mode,
  disabled,
  onCheckIn,
  onCancel,
  onRetry,
  pickup,
}: {
  item: RosterItem;
  /** 성경학교·캠프 (#1229): the 데려간 사람 row shows, empty as "–" once the person has left. */
  pickup: boolean;
  /** Published group name, or null before the first publish. */
  group: string | null;
  request: PendingRequest | undefined;
  mode: DeskMode;
  disabled: boolean;
  onCheckIn: () => void;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const busy = request?.phase === "sending";
  const unknown = request !== undefined && !busy;
  const done = item.checkIn?.status === "CHECKED_IN";
  const label = participantLabel(item);
  const record = checkInRecord(item);
  const left = departureWhen(item);
  const pickedUpBy = item.departure?.status === "DEPARTED" ? item.departure.pickedUpBy : null;
  const when = mode === "departure" ? leavingWhen(item) : expectedWhen(item);
  // Same value as the roster row's room line (G5 #460); nothing before the room publication (#703).
  const roomText = deskRoomText(item.room, item.lodging);
  return (
    <section className="event-field__detail" aria-labelledby="field-detail-name">
      <p className="event-field__detail-kicker">선택한 참가자</p>
      <div className="event-field__detail-head">
        <h3 className="event-field__detail-name" id="field-detail-name">
          <ApplicantLink applicationId={item.applicationId}>{label}</ApplicantLink>
        </h3>
        <StatusChip state={fieldState(item)} unknown={unknown} item={item} mode={mode} />
      </div>
      {when || item.phoneLast4 ? (
        <p className="event-field__detail-meta">
          {[when ?? "", item.phoneLast4 ? `끝자리 ${item.phoneLast4}` : ""].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      {/* Read-only values as label-value rows, not field boxes (SCENE DS 05 참가자 상세 172:7, #485). The
          check-in state is the chip beside the name, so it is not repeated here. */}
      <dl className="event-field__detail-fields">
        {group !== null ? (
          <div className="event-field__detail-field">
            <dt>조</dt>
            <dd>{group}</dd>
          </div>
        ) : null}
        {roomText ? (
          <div className="event-field__detail-field">
            <dt>방</dt>
            <dd>{roomText}</dd>
          </div>
        ) : null}
        {record ? (
          <div className="event-field__detail-field">
            <dt>기록</dt>
            <dd>{record}</dd>
          </div>
        ) : null}
        {left ? (
          <div className="event-field__detail-field">
            <dt>떠남</dt>
            <dd>{left}</dd>
          </div>
        ) : null}
        {left && (pickedUpBy || pickup) ? (
          <div className="event-field__detail-field">
            <dt>데려간 사람</dt>
            <dd>{pickedUpBy ?? "–"}</dd>
          </div>
        ) : null}
      </dl>
      <div className="event-field__detail-action">
        <RowAction
          mode={mode}
          item={item}
          label={label}
          done={done}
          busy={busy}
          request={unknown ? request : undefined}
          disabled={disabled}
          onCheckIn={onCheckIn}
          onCancel={onCancel}
          onRetry={onRetry}
        />
      </div>
    </section>
  );
}

function QrIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="2.5" y="2.5" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="12" y="2.5" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="2.5" y="12" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <path d="M12 12h2.5v2.5H12zM15 15h2.5v2.5H15zM15 12h2.5M12 17.5h1.5" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

/** 미도착 first: it is what the desk acts on. 도착 예정 hides when nobody is expected later (unless chosen). */
const FILTERS: readonly (readonly [Filter, string])[] = [["all", "전체"], ...FIELD_STATE_LABELS];

/** 떠남 (#964): everyone who arrived, then 떠날 예정 (leaving today or earlier, no record), then 떠남. */
const DEPARTURE_FILTERS: readonly (readonly [Filter, string])[] = [
  ["all", "전체"],
  ["due", "떠날 예정"],
  ["departed", "떠남"],
];

type DeskCounts = FieldCounts & { due: number; departed: number };

function deskCounts(summary: CheckInSummary): DeskCounts {
  return { ...fieldCounts(summary), due: summary.departure.due, departed: summary.departure.departed };
}

function visibleFilters(
  counts: FieldCounts | null,
  filter: Filter | null,
  mode: DeskMode = "arrival",
): (readonly [Filter, string])[] {
  if (mode === "departure") return [...DEPARTURE_FILTERS];
  return FILTERS.filter(([value]) => value !== "expected" || filter === "expected" || (counts?.expected ?? 0) > 0);
}

/**
 * 미도착 is "not checked in and not 도착 예정"; the roster query takes one arrival state, so this reads every
 * not-checked-in page (a few hundred people at most, as the 조별 view does) and drops the 도착 예정 people.
 */
async function listAbsent(eventId: string, q: string, signal?: AbortSignal): Promise<ItemPage<RosterItem>> {
  const items: RosterItem[] = [];
  for (let page = 0; ; page += 1) {
    const result = await listCheckInRoster(eventId, { q: q || undefined, checkedIn: false, page, size: PAGE_SIZE }, signal);
    items.push(...result.items.filter((item) => fieldState(item) === "absent"));
    if (page + 1 >= result.page.totalPages) {
      return { items, page: { number: 0, size: items.length, totalItems: items.length, totalPages: 1 } };
    }
  }
}

/** 조별 (#522): the 전체 chips' words and numbers ("전체 6"), not pressable; the filter is in 전체. */
function FieldCountChips({ counts }: { counts: FieldCounts }) {
  return visibleFilters(counts, null).map(([value, label]) => (
    <span key={value} className="event-field__filter event-field__filter--static">
      {label}
      <span className="event-field__filter-count"> {counts[value as keyof FieldCounts].toLocaleString("ko-KR")}</span>
    </span>
  ));
}

/** While the 체크인 현황 is loading or failed, in the place of the numbers. */
function SummaryState({ summary }: { summary: UseQueryResult<CheckInSummary> }) {
  if (summary.data) return null;
  if (summary.isError) {
    return (
      <span className="event-field__inline-error">
        <span>현황을 불러오지 못했어요.</span>
        <RetryButton onClick={() => reloadQuery(summary)} size={32}>
          다시 시도
        </RetryButton>
      </span>
    );
  }
  return <span className="event-field__muted">현황을 불러오는 중이에요.</span>;
}

function GroupsSection({
  published,
  rosterAll,
  ...rest
}: {
  published: UseQueryResult<PublishedGroups>;
  rosterAll: UseQueryResult<RosterItem[]>;
} & Omit<Parameters<typeof FieldGroups>[0], "stats">) {
  if (published.isError) {
    if (isApiError(published.error, "FORBIDDEN")) {
      return <p className="event-field__muted">{sentenceLines("조 편성을 볼 권한이 없어요. 전체 보기에서 명단을 확인해 주세요.")}</p>;
    }
    return (
      <div className="event-field__inline-error">
        <p>공개된 조 편성을 불러오지 못했어요.</p>
        <RetryButton onClick={() => reloadQuery(published)}>
          다시 시도
        </RetryButton>
      </div>
    );
  }
  if (!published.data) return <p className="event-field__muted">조 편성을 불러오는 중이에요.</p>;
  if (!published.data.publishedAt) {
    return <p className="event-field__muted">{sentenceLines("아직 공개된 조 편성이 없어요. 조 편성을 공개하면 조별로 볼 수 있어요.")}</p>;
  }
  if (rosterAll.isError && !rosterAll.data) {
    return (
      <div className="event-field__inline-error">
        <p>명단을 불러오지 못했어요.</p>
        <RetryButton onClick={() => reloadQuery(rosterAll)}>
          다시 시도
        </RetryButton>
      </div>
    );
  }
  if (!rosterAll.data) return <p className="event-field__muted">명단을 불러오는 중이에요.</p>;
  return <FieldGroups stats={buildGroupStats(published.data, rosterAll.data)} {...rest} />;
}

function PendingList({
  pending,
  online,
  onRetry,
}: {
  pending: PendingRequest[];
  online: boolean;
  onRetry: (request: PendingRequest) => void;
}) {
  return (
    <section className="event-field__pending" aria-labelledby="field-pending-title">
      <h2 className="event-field__pending-title" id="field-pending-title">
        확인 안 된 요청 {pending.length.toLocaleString("ko-KR")}건
      </h2>
      <p className="event-field__pending-note">
        {sentenceLines(
          "처리됐는지 아직 몰라요. 이 화면을 닫거나 새로 고치면 이 목록은 사라져요. 사라졌다면 명단에서 실제 상태를 확인해 주세요.",
        )}
      </p>
      <ul className="event-field__pending-list">
        {pending.map((request) => (
          <li key={request.target} className="event-field__pending-item">
            <div>
              <p className="event-field__pending-name">{actionLabel(request.action)}</p>
              <p className="event-field__meta">{sentenceLines(phaseCopy(request.phase))}</p>
            </div>
            {request.phase === "sending" ? null : (
              <Button
                type="button"
                variant="secondary"
                size={40}
                disabled={!online}
                aria-label={`${actionLabel(request.action)} 다시 시도`}
                onClick={() => onRetry(request)}
              >
                다시 시도
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CancelDialog({
  item,
  departure,
  busy,
  onClose,
  onConfirm,
}: {
  item: RosterItem;
  /** 떠남 취소 (#964) instead of 체크인 취소. */
  departure: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <ConfirmDialog
      title={`${participantLabel(item)} 님의 ${departure ? "떠남" : "체크인"}을 취소할까요?`}
      onClose={onClose}
      dismiss="돌아가기"
      dismissDisabled={busy}
      touch
      actions={
        <>
          <DialogAction variant="danger" loading={busy} onClick={() => onConfirm(reason)}>
            취소하기
          </DialogAction>
        </>
      }
    >
      <p>{departure ? "취소하면 도착으로 돌아가요." : "취소하면 미도착으로 돌아가고, 다시 체크인할 수 있어요."}</p>
      <label className="event-field__reason-label" htmlFor="field-cancel-reason">
        취소 사유 (선택)
      </label>
      <textarea
        id="field-cancel-reason"
        className="event-field__reason"
        value={reason}
        maxLength={CANCEL_REASON_MAX}
        rows={2}
        onChange={(change) => setReason(change.target.value)}
      />
    </ConfirmDialog>
  );
}

/** The older of the two reads, so the time never claims a list fresher than it is. 0 means never read. */
function lastReadAt(summaryAt: number, listAt: number | undefined): number | null {
  const reads = [summaryAt, listAt ?? summaryAt].filter((at) => at > 0);
  return reads.length === 2 ? Math.min(...reads) : null;
}

function blockedReason(
  status: LifecycleStatus,
  summary: Pick<CheckInSummary, "dateBlock" | "startDate"> | null,
  mayWrite: boolean,
  permissionsPending: boolean,
): string | null {
  if (status === "DRAFT") return "행사 운영을 시작하면 체크인할 수 있어요. 지금은 명단만 볼 수 있어요.";
  if (status === "ENDED") return "종료된 행사라 체크인과 취소를 할 수 없어요.";
  if (status === "ARCHIVED") return "보관된 행사라 체크인과 취소를 할 수 없어요.";
  // 행사 첫날부터 (#901): the server judges the date; the screen only names it.
  if (summary?.dateBlock) return dateBlockCopy(summary.dateBlock, summary.startDate);
  if (permissionsPending) return null;
  if (!mayWrite) return "체크인 권한이 없어 명단만 볼 수 있어요. 행사 Owner에게 권한을 요청해 주세요.";
  return null;
}

function dateBlockCopy(block: string, startDate: unknown): string {
  if (block === "AFTER_END_DATE") return "행사 기간이 끝나 체크인할 수 없어요.";
  if (block === "BEFORE_START_DATE" && typeof startDate === "string") return `${monthDay(startDate)}부터 체크인할 수 있어요.`;
  return "행사 날짜를 정하면 그날부터 체크인할 수 있어요.";
}

function actionName(action: CheckInAction): string {
  if (action.kind === "check-in-batch" || action.kind === "depart-batch") return "";
  return "mode" in action && action.mode === "QR" ? "" : action.name;
}

/** Who can be picked in the select mode (DEC-135): 도착 takes the people not in yet, 떠남 the people in and not left. */
function pickable(item: RosterItem, mode: DeskMode): boolean {
  const arrived = item.checkIn?.status === "CHECKED_IN";
  if (mode === "arrival") return !arrived;
  return arrived && item.departure?.status !== "DEPARTED";
}

function actionLabel(action: CheckInAction): string {
  if (action.kind === "check-in-batch") {
    return action.mode === "QR" ? "가족 QR 체크인" : `${action.names.length.toLocaleString("ko-KR")}명 도착`;
  }
  if (action.kind === "depart-batch") {
    return action.mode === "QR" ? "가족 QR 떠남" : `${action.names.length.toLocaleString("ko-KR")}명 떠남`;
  }
  if (action.kind === "cancel") return `${action.name} 님 체크인 취소`;
  if (action.kind === "cancel-departure") return `${action.name} 님 떠남 취소`;
  if (action.kind === "depart") return action.mode === "QR" ? "QR 스캔 떠남" : `${action.name} 님 떠남`;
  if (action.mode === "QR") return "QR 스캔 체크인";
  return `${action.name} 님 체크인`;
}

function phaseCopy(phase: PendingRequest["phase"]): string {
  if (phase === "sending") return "보내는 중이에요.";
  if (phase === "offline") return "오프라인이라 연결되면 다시 보내요.";
  return "응답을 받지 못했어요. 다시 시도해 주세요.";
}

function deliveryNotice(action: CheckInAction, delivery: Exclude<ActionDelivery, { kind: "refused" }>): Notice {
  const label = actionLabel(action);
  const [object, subject] = [pickJosa(label, "을/를"), pickJosa(label, "이/가")];
  if (delivery.kind === "offline") {
    return { tone: "info", text: `오프라인이에요. 연결되면 ${label}${object} 다시 보낼게요.` };
  }
  if (delivery.kind === "unconfirmed") {
    return {
      tone: "error",
      text: `${label}${subject} 처리됐는지 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.`,
    };
  }
  if (action.kind === "cancel") return cancelNotice(delivery.value as CancelResult, action.name);
  if (action.kind === "cancel-departure") {
    return (delivery.value as DepartureCancelResult).result === "ALREADY_CANCELLED"
      ? { tone: "info", text: `${action.name} 님의 떠남은 이미 취소돼 있어요.` }
      : { tone: "success", text: `${action.name} 님의 떠남을 취소했어요.` };
  }
  if (action.kind === "depart") return departureNotice(delivery.value as DepartureResult);
  if (action.kind === "check-in-batch" || action.kind === "depart-batch") {
    return batchNotice(delivery.value as BatchCheckInResult | BatchDepartureResult, action.kind === "depart-batch");
  }
  return checkInNotice(delivery.value as CheckInResult);
}

/** 여러 명 (DEC-135): the counts only, "도착 3 · 이미 1 · 신청 취소 1". */
function batchNotice(result: BatchCheckInResult | BatchDepartureResult, departure: boolean): Notice {
  const words: Record<string, string> = departure
    ? { DEPARTED: "떠남", ALREADY_DEPARTED: "이미", NOT_CHECKED_IN: "도착 전", APPLICATION_NOT_SUBMITTED: "신청 취소" }
    : { CHECKED_IN: "도착", ALREADY_CHECKED_IN: "이미", APPLICATION_NOT_SUBMITTED: "신청 취소" };
  const counts = new Map<string, number>();
  for (const item of result.items) counts.set(item.result, (counts.get(item.result) ?? 0) + 1);
  const parts = Object.entries(words).flatMap(([result, word]) => {
    const count = counts.get(result) ?? 0;
    return count > 0 ? [`${word} ${count.toLocaleString("ko-KR")}`] : [];
  });
  const done = departure ? "DEPARTED" : "CHECKED_IN";
  const clean = result.items.length > 0 && result.items.every((item) => item.result === done);
  return { tone: clean ? "success" : "info", text: parts.join(" · ") || "0명" };
}

function reconnectNotice(settled: Settled[]): Notice {
  const left = settled.filter(
    (item) => item.delivery.kind === "unconfirmed" || item.delivery.kind === "offline",
  ).length;
  const refused = settled.filter((item) => item.delivery.kind === "refused").length;
  const sent = settled.length - left - refused;
  if (settled.length === 0) return { tone: "info", text: "다시 연결됐어요. 현황을 새로 불러왔어요." };
  const parts = [`다시 연결돼 ${sent.toLocaleString("ko-KR")}건을 처리했어요`];
  if (refused > 0) parts.push(`${refused.toLocaleString("ko-KR")}건은 처리할 수 없었어요`);
  if (left > 0) parts.push(`${left.toLocaleString("ko-KR")}건은 아직 확인 안 됨이에요`);
  return { tone: left + refused > 0 ? "error" : "success", text: `${parts.join(", ")}. 현황을 새로 불러왔어요.` };
}

function checkInNotice(result: CheckInResult): Notice {
  const name = participantLabel(result.participant);
  if (result.result === "ALREADY_CHECKED_IN") {
    const by = result.checkIn.checkedInByDisplayName ? ` · ${result.checkIn.checkedInByDisplayName}` : "";
    return {
      tone: "info",
      text: `${name} 님은 이미 체크인했어요 (${formatPublishedAt(result.checkIn.checkedInAt, new Date())}${by}).${roomNoticeSuffix(result.room, result.lodging)}`,
    };
  }
  // 방 (G5 #460): the desk can tell the room right after the check-in.
  return { tone: "success", text: `${name} 님을 체크인했어요.${roomNoticeSuffix(result.room, result.lodging)}` };
}

function departureNotice(result: DepartureResult): Notice {
  const name = participantLabel(result.participant);
  if (result.result === "ALREADY_DEPARTED") {
    return { tone: "info", text: `${name} 님은 이미 떠남으로 기록돼 있어요 (${formatPublishedAt(result.departure.departedAt, new Date())}).` };
  }
  return { tone: "success", text: `${name} 님을 떠남으로 기록했어요.` };
}

function cancelNotice(result: CancelResult, name: string): Notice {
  if (result.result === "ALREADY_CANCELLED") return { tone: "info", text: `${name} 님의 체크인은 이미 취소돼 있어요.` };
  return { tone: "success", text: `${name} 님의 체크인을 취소했어요.` };
}

function failureCopy(error: unknown, name: string): string {
  if (isApiError(error, "EVENT_ENDED")) return "종료된 행사라 체크인과 취소를 할 수 없어요.";
  if (isApiError(error, "EVENT_ARCHIVED")) return "보관된 행사라 체크인과 취소를 할 수 없어요.";
  if (isApiError(error, "INVALID_STATE_TRANSITION")) {
    if (error.extensions.reason === "APPLICATION_NOT_SUBMITTED") {
      return `${name} 님은 신청을 취소해서 체크인할 수 없어요.`;
    }
    if (error.extensions.reason === "NOT_CHECKED_IN") return `${name} 님은 아직 도착 체크인 전이에요.`;
    if (error.extensions.reason === "DEPARTED") return `${name} 님의 떠남을 먼저 취소해 주세요.`;
    const reason = error.extensions.reason;
    if (reason === "BEFORE_START_DATE" || reason === "NO_START_DATE" || reason === "AFTER_END_DATE") {
      return dateBlockCopy(reason, error.extensions.startDate);
    }
    return "행사 운영을 시작하면 체크인할 수 있어요.";
  }
  if (isApiError(error, "FORBIDDEN")) return "체크인 권한이 없어요.";
  if (isApiError(error, "RESOURCE_NOT_FOUND")) return `${name} 님을 명단에서 찾지 못했어요. 명단을 새로 불러왔어요.`;
  return "처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
}

function emptyCopy(q: string, filter: Filter, mode: DeskMode): string {
  if (q) return `'${q}'에 맞는 참가자가 없어요.`;
  if (filter === "due") return "떠날 예정인 참가자가 없어요.";
  if (filter === "departed") return "떠난 참가자가 없어요.";
  if (mode === "departure") return "아직 도착한 참가자가 없어요.";
  if (filter === "absent") return "미도착 참가자가 없어요.";
  if (filter === "expected") return "도착 예정인 참가자가 없어요.";
  if (filter === "arrived") return "아직 도착한 참가자가 없어요.";
  return "신청을 마친 참가자가 아직 없어요.";
}
