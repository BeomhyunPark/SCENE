import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useParams } from "react-router";
import searchIcon from "../assets/icon-search.svg";
import { getCheckInSummary, ROSTER_QUERY_MAX, type CancelResult, type CheckInResult, type RosterItem } from "../api/checkIns";
import { enabledFeatures } from "../api/eventFeatures";
import type { EventDetail } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { CancelDialog } from "./EventField";
import { FieldScan } from "./EventFieldScan";
import { EventScreen } from "./EventScreen";
import { cancelNotice, checkInNotice, type Notice } from "./fieldNotices";
import {
  practicePerson,
  practiceOpen,
  practiceRoster,
  practise,
  PRACTICE_VISITORS,
  type PracticeRecords,
  type PracticeShows,
} from "./fieldPractice";
import { FieldRosterRow } from "./FieldRosterRow";
import { fieldState, type FieldState } from "./fieldState";
import { OperatorShell } from "./OperatorShell";
import { QrCode } from "./ParticipantCheckIn";
import { QrIcon } from "./QrIcon";
import { sentenceLines } from "./sentenceLines";
import type { ActionDelivery, CheckInAction } from "./useCheckInQueue";
import { useSay } from "./eventWordsContext";
import { useWideField } from "./useWideField";
import "./EventField.css";
import "./EventFieldPractice.css";

/** How often the practice asks whether the real desk has opened; the same pace as 현장 운영. */
const WATCH_MS = 10_000;

/**
 * 접수 연습 (DEC-192): the 현장 운영 desk with pretend participants, open only until the event takes real
 * check-ins. One volunteer shows "참가자 QR" on a phone or PC, another scans it. Nothing is sent or stored
 * (fieldPractice.ts); each device has its own practice and starts over when the screen opens again.
 */
export function EventFieldPractice() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <PracticeBody event={event} spaceName={spaceName} />}
    </EventScreen>
  );
}

function PracticeBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventHref = `/events/${event.eventId}`;
  const [tab, setTab] = useState<"desk" | "qr">("desk");
  const [records, setRecords] = useState<PracticeRecords>(new Map());
  const [visitor, setVisitor] = useState(0);
  /** "처음부터" also closes the scanner and clears the search and the last notice. */
  const [round, setRound] = useState(0);
  const summary = useQuery({
    queryKey: queryKeys.checkInSummary(event.eventId),
    queryFn: ({ signal }) => getCheckInSummary(event.eventId, signal),
    refetchInterval: WATCH_MS,
  });
  const status = summary.data?.eventStatus ?? event.lifecycleStatus;
  if (summary.data && !practiceOpen(status, summary.data.dateBlock)) return <Navigate to={`${eventHref}/field`} replace />;

  const features = enabledFeatures(event);
  const shows: PracticeShows = { groups: features.has("groups"), rooms: features.has("rooms") };

  return (
    <OperatorShell title="접수 연습" spaceName={spaceName} eventName={event.name} eventHref={eventHref} framed>
      <div className="event-field">
        <header className="event-field__head">
          <BackLink to={`${eventHref}/field`} label="현장 운영" />
        </header>
        <div className="field-practice__band">
          <span className="field-practice__chip">연습 중</span>
          <span className="field-practice__note">실제 기록에는 남지 않아요</span>
          <Button
            type="button"
            variant="secondary"
            size={32}
            onClick={() => {
              setRecords(new Map());
              setVisitor(0);
              setRound((value) => value + 1);
            }}
          >
            처음부터
          </Button>
        </div>
        <div className="event-field__view-bar">
          <div className="event-field__views" role="group" aria-label="연습 화면">
            {(
              [
                ["desk", "접수"],
                ["qr", "참가자 QR"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="event-field__view scene-press scene-press--quiet"
                aria-pressed={tab === value}
                onClick={() => setTab(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {tab === "desk" ? (
          <PracticeDesk key={round} records={records} onRecords={setRecords} shows={shows} />
        ) : (
          <PracticeVisitors index={visitor} onIndex={setVisitor} />
        )}
      </div>
    </OperatorShell>
  );
}

type Filter = "all" | Exclude<FieldState, "expected">;

const FILTERS: readonly (readonly [Filter, string])[] = [
  ["all", "전체"],
  ["absent", "미도착"],
  ["arrived", "도착"],
];

function PracticeDesk({
  records,
  onRecords,
  shows,
}: {
  records: PracticeRecords;
  onRecords: (records: PracticeRecords) => void;
  shows: PracticeShows;
}) {
  const t = useSay();
  const wide = useWideField();
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cancelling, setCancelling] = useState<RosterItem | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  /** The scanner answers later than the render that sent it, so it reads the records from here. */
  const latest = useRef(records);
  useEffect(() => {
    latest.current = records;
  }, [records]);

  // Leaving the tab closes the scanner, as on 현장 운영, so the camera does not stay on in the background.
  useEffect(() => {
    if (!scanning) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") setScanning(false);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [scanning]);

  function submit(action: CheckInAction): Promise<ActionDelivery> {
    const answer = practise(latest.current, action, me.data?.displayName ?? null, shows);
    latest.current = answer.records;
    onRecords(answer.records);
    return Promise.resolve(answer.delivery);
  }

  function checkIn(item: RosterItem) {
    void submit({ kind: "check-in", mode: "MANUAL", participantId: item.participantId, name: item.name }).then((delivery) => {
      if (delivery.kind === "done") setNotice(checkInNotice(delivery.value as CheckInResult));
    });
  }

  function cancel(item: RosterItem, reason: string) {
    const checkInId = item.checkIn!.checkInId;
    void submit({ kind: "cancel", checkInId, participantId: item.participantId, name: item.name, reason }).then((delivery) => {
      setCancelling(null);
      if (delivery.kind === "done") setNotice(cancelNotice(delivery.value as CancelResult, item.name));
    });
  }

  const roster = practiceRoster(records, shows);
  const count = (value: Filter) => (value === "all" ? roster.length : roster.filter((item) => fieldState(item) === value).length);
  const text = q.trim();
  const items = roster.filter(
    (item) =>
      (filter === "all" || fieldState(item) === filter) &&
      (text === "" || item.name.includes(text) || Boolean(item.phoneLast4?.includes(text))),
  );
  const groupOf = (id: string) => practicePerson(id).group;

  const scanner = scanning ? (
    <FieldScan
      submit={submit}
      groupOf={shows.groups ? groupOf : undefined}
      onClose={() => setScanning(false)}
      onSearchInstead={() => {
        setScanning(false);
        searchRef.current?.focus();
      }}
      onEventBlocked={() => setScanning(false)}
    />
  ) : null;

  return (
    <div className={wide && scanner ? "event-field__layout event-field__layout--wide" : wide ? "event-field__layout event-field__layout--two" : "event-field__layout"}>
      <div className="event-field__queue">
        <div className="event-field__tools">
          <div className="event-field__search">
            <label className="event-field__sr-only" htmlFor="practice-search">
              이름 또는 전화 끝 4자리
            </label>
            <img className="event-field__search-icon" src={searchIcon} alt="" width={20} height={20} />
            <input
              id="practice-search"
              ref={searchRef}
              className="event-field__search-input"
              type="search"
              value={q}
              maxLength={ROSTER_QUERY_MAX}
              autoComplete="off"
              enterKeyHint="search"
              placeholder="이름 또는 전화 끝 4자리"
              onChange={(change) => setQ(change.target.value)}
            />
          </div>
          <button
            type="button"
            className="event-field__scan-open"
            aria-expanded={scanning}
            onClick={() => {
              setNotice(null);
              setScanning((open) => !open);
            }}
          >
            <QrIcon />
            QR 스캔
          </button>
        </div>
        <div className="event-field__controls">
          <div className="event-field__filters" role="group" aria-label="체크인 상태로 보기">
            {FILTERS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="event-field__filter scene-press scene-press--chip"
                aria-pressed={filter === value}
                aria-label={`${label} ${count(value)}명`}
                onClick={() => setFilter(value)}
              >
                {label}
                <span className="event-field__filter-count"> {count(value)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="event-field__notice-slot" aria-live="polite">
          {notice ? (
            <p className={`event-field__notice event-field__notice--${notice.tone}`} role="status">
              {sentenceLines(notice.text)}
            </p>
          ) : null}
        </div>
        {wide ? null : scanner}
        {items.length === 0 ? <p className="event-field__muted">{text ? `'${text}'에 맞는 참가자가 없어요.` : "참가자가 없어요."}</p> : null}
        {items.length > 0 ? (
          <ul className="event-field__list" aria-label="체크인 명단">
            {items.map((item) => (
              <FieldRosterRow
                key={item.participantId}
                item={item}
                note={shows.groups ? (groupOf(item.participantId) ?? t`조 없음`) : undefined}
                disabled={false}
                request={undefined}
                onCheckIn={() => checkIn(item)}
                onCancel={() => setCancelling(item)}
                onRetry={() => {}}
              />
            ))}
          </ul>
        ) : null}
      </div>
      {wide && scanner ? <div className="event-field__side">{scanner}</div> : null}
      {cancelling?.checkIn ? (
        <CancelDialog
          item={cancelling}
          departure={false}
          busy={false}
          onClose={() => setCancelling(null)}
          onConfirm={(reason) => cancel(cancelling, reason)}
        />
      ) : null}
    </div>
  );
}

/** What the next person in line holds up: their QR, one QR for a family, or a phone that is off. */
function PracticeVisitors({ index, onIndex }: { index: number; onIndex: (index: number) => void }) {
  const visitor = PRACTICE_VISITORS[index];
  const people = visitor.ids.map(practicePerson);
  const last = index === PRACTICE_VISITORS.length - 1;
  return (
    <section className="field-practice__visitor" aria-label="참가자 QR">
      <p className="field-practice__step">
        {index + 1} / {PRACTICE_VISITORS.length}
      </p>
      <h2 className="field-practice__name">{people.map((person) => person.name).join(" · ")}</h2>
      {visitor.code ? (
        <QrCode value={visitor.code} label={`${people.map((person) => person.name).join(" · ")} QR`} />
      ) : (
        <div className="field-practice__off">
          <p>휴대폰이 꺼졌어요</p>
          <p className="field-practice__off-phone">전화 끝자리 {people[0].phoneLast4}</p>
        </div>
      )}
      <div className="field-practice__moves">
        <Button type="button" variant="secondary" size={48} disabled={index === 0} onClick={() => onIndex(index - 1)}>
          이전
        </Button>
        <Button type="button" variant="primary" size={48} onClick={() => onIndex(last ? 0 : index + 1)}>
          {last ? "처음 사람" : "다음 사람"}
        </Button>
      </div>
    </section>
  );
}
