import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import searchIcon from "../assets/icon-search.svg";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import {
  FEE_GUIDE_MAX,
  FEE_MEMO_MAX,
  feeTotals,
  parseWon,
  getFeeBoard,
  saveFeePerson,
  saveFeeSettings,
  won,
  type FeeBoard,
  type FeePerson,
} from "../api/fees";
import { getMyPermissions } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { ApplicantLink } from "./ApplicantLink";
import { Button } from "./Button";
import { EventScreen } from "./EventScreen";
import { eventContext } from "./eventFormat";
import { OperatorShell } from "./OperatorShell";
import { participantLabel } from "./participantLabel";
import { RetryButton } from "./RetryButton";
import { SegmentedControl } from "./SegmentedControl";
import { sentenceLines } from "./sentenceLines";
import { Switch } from "./Switch";
import "./EventCreate.css";
import "./EventField.css";
import "./EventFees.css";

type Filter = "all" | "unpaid" | "paid";

/**
 * 회비 (DEC-132, api.md "회비"): one settings row (금액 · 입금 안내 · 마감) and the people with a SUBMITTED
 * application, each with a one-tap 입금 확인 switch, their own amount and a short memo behind 수정. A total line
 * above the list, 전체 / 확인 전 / 확인됨 and a name search. Needs FINANCE_READ to read and FINANCE_WRITE to change.
 * No Figma frame: 현장 운영's list rows and search, 행사 설정's fields, the SegmentedControl and Switch.
 */
export function EventFees() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <FeesBody event={event} spaceName={spaceName} />}</EventScreen>;
}

function FeesBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const board = useQuery({
    queryKey: queryKeys.feeBoard(eventId),
    queryFn: ({ signal }) => getFeeBoard(eventId, signal),
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
  });
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    retry: false,
  });
  const mayWrite = (permissions.data?.effective ?? []).includes("FINANCE_WRITE") && event.lifecycleStatus !== "ARCHIVED";
  // 신청이 없을 때 "참가 신청 준비"로 안내한다: 신청서를 고칠 권한이 있고 행사가 끝나기 전일 때만.
  const mayStartApplications =
    (permissions.data?.effective ?? []).includes("FORM_WRITE") && event.lifecycleStatus !== "ENDED" && event.lifecycleStatus !== "ARCHIVED";
  const context = eventContext(event);

  return (
    <OperatorShell title="회비" spaceName={spaceName} eventName={event.name} eventHref={`/events/${eventId}`} framed>
      <div className="event-fees">
        {context ? <p className="event-fees__context">{context}</p> : null}
        {board.data ? (
          <Fees eventId={eventId} board={board.data} mayWrite={mayWrite} mayStartApplications={mayStartApplications} />
        ) : isApiError(board.error) && board.error.status === 403 ? (
          <p className="event-fees__blocked" role="note">
            {sentenceLines("회비를 볼 권한이 없어요. 행사 Owner에게 요청해 주세요.")}
          </p>
        ) : board.isError ? (
          <div className="event-fees__blocked">
            <p>회비를 불러오지 못했어요.</p>
            <RetryButton onClick={() => reloadQuery(board)}>다시 시도</RetryButton>
          </div>
        ) : (
          <p className="event-fees__muted" role="status">
            불러오는 중이에요.
          </p>
        )}
      </div>
    </OperatorShell>
  );
}

function Fees({ eventId, board, mayWrite, mayStartApplications }: { eventId: string; board: FeeBoard; mayWrite: boolean; mayStartApplications: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const totals = feeTotals(board.people);
  const q = search.trim();
  const shown = useMemo(
    () =>
      board.people.filter(
        (person) =>
          (filter === "all" || (filter === "paid") === person.paid) && (q.length === 0 || participantLabel(person).includes(q)),
      ),
    [board.people, filter, q],
  );
  const total: [string, string][] = [
    ["확인", `${totals.paid} / ${totals.total}명`],
    ...(totals.priced
      ? ([
          ["받은 금액", won(totals.received)],
          ["남은 금액", won(totals.remaining)],
        ] as [string, string][])
      : []),
  ];

  return (
    <>
      <Settings eventId={eventId} board={board} mayWrite={mayWrite} />
      <section className="event-fees__people" aria-label="입금 확인">
        <dl className="event-fees__total" role="status">
          {total.map(([name, value]) => (
            <div key={name} className="event-fees__total-cell">
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="event-fees__tools">
          <SegmentedControl
            label="입금 상태"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "전체" },
              { value: "unpaid", label: `확인 전 ${totals.total - totals.paid}` },
              { value: "paid", label: `확인됨 ${totals.paid}` },
            ]}
          />
          <div className="event-field__search event-fees__search">
            <label className="event-field__sr-only" htmlFor="fees-search">
              이름 검색
            </label>
            <img className="event-field__search-icon" src={searchIcon} alt="" width={20} height={20} />
            <input
              id="fees-search"
              className="event-field__search-input"
              type="search"
              value={search}
              placeholder="이름 검색"
              onChange={(change) => setSearch(change.target.value)}
            />
          </div>
        </div>
        {board.people.length === 0 ? (
          <p className="event-fees__muted">
            아직 신청한 사람이 없어요.
            {mayStartApplications ? (
              <>
                {" "}
                <br />
                <Link className="scene-press scene-press--text" to={`/events/${eventId}/participants/setup`}>
                  참가 신청 준비
                </Link>
                에서 신청을 열어 보세요.
              </>
            ) : null}
          </p>
        ) : shown.length === 0 ? (
          <p className="event-fees__muted">맞는 사람이 없어요.</p>
        ) : (
          <ul className="event-field__list event-fees__list">
            {shown.map((person) => (
              <PersonRow key={person.participantId} eventId={eventId} person={person} mayWrite={mayWrite} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** 금액 · 입금 안내 · 마감 in one row; 저장 shows only once something changed. */
function Settings({ eventId, board, mayWrite }: { eventId: string; board: FeeBoard; mayWrite: boolean }) {
  const queryClient = useQueryClient();
  const stored = board.settings;
  const [amount, setAmount] = useState(amountText(stored.amount));
  const [guide, setGuide] = useState(stored.guide ?? "");
  const [dueDate, setDueDate] = useState(stored.dueDate ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [seenVersion, setSeenVersion] = useState(stored.version);
  // Someone else saved (or this save came back): the fields follow the stored values.
  if (seenVersion !== stored.version) {
    setSeenVersion(stored.version);
    setAmount(amountText(stored.amount));
    setGuide(stored.guide ?? "");
    setDueDate(stored.dueDate ?? "");
  }
  const parsed = parseWon(amount);
  const invalid = parsed === undefined;
  const changed =
    (parsed ?? null) !== stored.amount || (guide.trim() || null) !== stored.guide || (dueDate || null) !== stored.dueDate;

  async function submit(form: FormEvent) {
    form.preventDefault();
    if (invalid || !changed) return;
    setSaving(true);
    setError("");
    try {
      const next = await saveFeeSettings(eventId, { amount: parsed ?? null, guide: guide.trim() || null, dueDate: dueDate || null }, stored.version);
      queryClient.setQueryData<FeeBoard>(queryKeys.feeBoard(eventId), (old) =>
        old
          ? {
              settings: next,
              people: old.people.map((person) => ({ ...person, amount: person.customAmount ?? next.amount })),
            }
          : old,
      );
    } catch (caught) {
      setError(isApiError(caught, "CONCURRENT_MODIFICATION") ? "다른 사람이 먼저 고쳤어요. 새로 불러왔어요." : "저장하지 못했어요.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.feeBoard(eventId) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="event-fees__settings" aria-label="회비 설정" onSubmit={submit}>
      <div className="event-create__field event-fees__amount">
        <label className="event-create__label" htmlFor="fees-amount">
          금액
        </label>
        <span className="event-create__control">
          <input
            id="fees-amount"
            value={amount}
            inputMode="numeric"
            placeholder="150,000"
            disabled={!mayWrite}
            aria-invalid={invalid || undefined}
            onChange={(change) => setAmount(change.target.value)}
          />
          <span className="event-create__unit" aria-hidden="true">
            원
          </span>
        </span>
      </div>
      <div className="event-create__field event-fees__guide">
        <label className="event-create__label" htmlFor="fees-guide">
          입금 안내
        </label>
        <span className="event-create__control">
          <input
            id="fees-guide"
            value={guide}
            maxLength={FEE_GUIDE_MAX}
            placeholder="은행 계좌번호 예금주"
            disabled={!mayWrite}
            onChange={(change) => setGuide(change.target.value)}
          />
        </span>
      </div>
      <div className="event-create__field event-fees__due">
        <label className="event-create__label" htmlFor="fees-due">
          마감
        </label>
        <span className="event-create__control">
          <input id="fees-due" type="date" value={dueDate} disabled={!mayWrite} onChange={(change) => setDueDate(change.target.value)} />
        </span>
      </div>
      {mayWrite ? (
        <div className="event-fees__save">
          <Button type="submit" variant="primary" size={40} loading={saving} disabled={!changed || invalid}>
            저장
          </Button>
        </div>
      ) : null}
      {error ? (
        <p className="event-fees__error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function PersonRow({ eventId, person, mayWrite }: { eventId: string; person: FeePerson; mayWrite: boolean }) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const label = participantLabel(person);
  const labelId = `fee-${person.participantId}`;

  async function save(change: Parameters<typeof saveFeePerson>[2]): Promise<boolean> {
    setPending(true);
    setError("");
    try {
      const next = await saveFeePerson(eventId, person.participantId, change, person.version);
      queryClient.setQueryData<FeeBoard>(queryKeys.feeBoard(eventId), (old) =>
        old ? { ...old, people: old.people.map((row) => (row.participantId === next.participantId ? next : row)) } : old,
      );
      return true;
    } catch (caught) {
      setError(isApiError(caught, "CONCURRENT_MODIFICATION") ? "다른 사람이 먼저 고쳤어요." : "저장하지 못했어요.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.feeBoard(eventId) });
      return false;
    } finally {
      setPending(false);
    }
  }

  const meta = [
    // 기본 금액은 위 설정에 있으니 줄마다 다시 쓰지 않고, 사람마다 다른 금액만 보인다.
    person.amount === null || person.customAmount === null ? "" : won(person.amount),
    person.customAmount !== null ? "금액 조정" : "",
    person.memo ?? "",
  ].filter(Boolean);
  const record = person.paid ? [person.confirmedByName, person.paidAt ? paidAtText(person.paidAt) : ""].filter(Boolean).join(" · ") : "";

  return (
    <li
      className={["event-field__row", "event-fees__row", person.paid ? "event-fees__row--paid" : "", editing ? "event-fees__row--editing" : ""]
        .filter(Boolean)
        .join(" ")}
      aria-labelledby={labelId}
    >
      <div className="event-field__row-main">
        <ApplicantLink applicationId={person.applicationId || null} className="event-field__name" id={labelId}>
          {label}
        </ApplicantLink>
        {meta.length > 0 ? <span className="event-field__meta event-fees__meta">{meta.join(" · ")}</span> : null}
        {record ? <span className="event-field__meta">{record}</span> : null}
        {error ? (
          <span className="event-fees__error" role="alert">
            {error}
          </span>
        ) : null}
        {editing ? (
          <PersonEditor
            person={person}
            pending={pending}
            onCancel={() => setEditing(false)}
            onSave={async (change) => {
              if (await save(change)) setEditing(false);
            }}
          />
        ) : null}
      </div>
      <div className="event-fees__row-side">
        {mayWrite && !editing ? (
          <button type="button" className="event-fees__edit scene-press scene-press--text" onClick={() => setEditing(true)} aria-label={`${label} 금액·메모 수정`}>
            수정
          </button>
        ) : null}
        <Switch
          checked={person.paid}
          pending={pending && !editing}
          disabled={!mayWrite}
          label="입금 확인"
          aria-label={`${label} 입금 확인`}
          onChange={(next) => void save({ paid: next })}
        />
      </div>
    </li>
  );
}

function PersonEditor({
  person,
  pending,
  onCancel,
  onSave,
}: {
  person: FeePerson;
  pending: boolean;
  onCancel: () => void;
  onSave: (change: { customAmount: number | null; memo: string | null }) => void;
}) {
  const [amount, setAmount] = useState(amountText(person.customAmount));
  const [memo, setMemo] = useState(person.memo ?? "");
  const parsed = parseWon(amount);
  const id = person.participantId;
  return (
    <form
      className="event-fees__editor"
      onSubmit={(submit) => {
        submit.preventDefault();
        if (parsed === undefined) return;
        onSave({ customAmount: parsed, memo: memo.trim() || null });
      }}
    >
      <div className="event-create__field">
        <label className="event-create__label" htmlFor={`fee-amount-${id}`}>
          이 사람 금액
        </label>
        <span className="event-create__control">
          <input
            id={`fee-amount-${id}`}
            value={amount}
            inputMode="numeric"
            placeholder={person.amount === null || person.customAmount !== null ? "" : person.amount.toLocaleString("ko-KR")}
            aria-invalid={parsed === undefined || undefined}
            onChange={(change) => setAmount(change.target.value)}
          />
          <span className="event-create__unit" aria-hidden="true">
            원
          </span>
        </span>
      </div>
      <div className="event-create__field">
        <label className="event-create__label" htmlFor={`fee-memo-${id}`}>
          메모
        </label>
        <span className="event-create__control">
          <input id={`fee-memo-${id}`} value={memo} maxLength={FEE_MEMO_MAX} onChange={(change) => setMemo(change.target.value)} />
        </span>
      </div>
      <div className="event-fees__editor-actions">
        <Button type="button" variant="tertiary" size={32} onClick={onCancel}>
          취소
        </Button>
        <Button type="submit" variant="secondary" size={32} loading={pending} disabled={parsed === undefined}>
          저장
        </Button>
      </div>
    </form>
  );
}

/** 150000 → "150,000"; null → "". */
function amountText(amount: number | null): string {
  return amount === null ? "" : amount.toLocaleString("ko-KR");
}

/** "1/15 14:30" in Seoul time. */
function paidAtText(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("month")}/${part("day")} ${part("hour")}:${part("minute")}`;
}
