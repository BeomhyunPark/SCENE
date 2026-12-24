import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import { enabledFeatures } from "../api/eventFeatures";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import {
  EXPENSE_CATEGORY_MAX,
  EXPENSE_INCOME_LABEL_MAX,
  EXPENSE_INCOMES_MAX,
  EXPENSE_PAYER_MAX,
  EXPENSE_STORE_MAX,
  addExpense,
  addReceipt,
  deleteExpense,
  expensePhotoUrl,
  expensePhotosUrl,
  expenseSheetUrl,
  expenseTotals,
  getExpenseBoard,
  newClientId,
  saveExpense,
  saveExpenseSettings,
  type Expense,
  type ExpenseBoard,
  type ExpenseIncome,
} from "../api/expenses";
import { parseWon, won } from "../api/fees";
import { getMyPermissions } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { Button } from "./Button";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { dequeue, enqueue, onQueueChange, queued, shrink, type QueuedReceipt } from "./receiptQueue";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { Switch } from "./Switch";
import "./EventCreate.css";
import "./EventExpenses.css";

type Tab = "receipts" | "settlement";
type Filter = "all" | "check" | "owed";

/**
 * 지출 (DEC-159, api.md "지출"). The person who keeps the money takes a photo of each receipt as it comes:
 * 영수증 찍기 opens the camera, and the photo goes into a list on the phone first, then up one by one while
 * there is a signal. The server reads the shop, amount and day; a row it was unsure of says 확인 필요, and a
 * tap opens it to fix (a sheet on a phone, a panel beside the table on a wide screen). 정산표 sums what came in
 * (회비 while it is on, and incomes typed here) and what went out by category, and lists who paid first.
 */
export function EventExpenses() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <ExpensesBody event={event} spaceName={spaceName} />}</EventScreen>;
}

function ExpensesBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const board = useQuery({
    queryKey: queryKeys.expenseBoard(eventId),
    queryFn: ({ signal }) => getExpenseBoard(eventId, signal),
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
  const withFee = enabledFeatures(event).has("fees");

  return (
    <OperatorShell title="지출" spaceName={spaceName} eventName={event.name} eventHref={`/events/${eventId}`} framed>
      <div className="expenses">
        {board.data ? (
          <Expenses eventId={eventId} board={board.data} mayWrite={mayWrite} withFee={withFee} />
        ) : isApiError(board.error) && board.error.status === 403 ? (
          <p className="expenses__blocked" role="note">
            {sentenceLines("지출을 볼 권한이 없어요. 행사 Owner에게 요청해 주세요.")}
          </p>
        ) : board.isError ? (
          <div className="expenses__blocked">
            <p>지출을 불러오지 못했어요.</p>
            <RetryButton onClick={() => reloadQuery(board)}>다시 시도</RetryButton>
          </div>
        ) : (
          <p className="expenses__muted" role="status">
            불러오는 중이에요.
          </p>
        )}
      </div>
    </OperatorShell>
  );
}

function Expenses({ eventId, board, mayWrite, withFee }: { eventId: string; board: ExpenseBoard; mayWrite: boolean; withFee: boolean }) {
  const [tab, setTab] = useState<Tab>("receipts");
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const queue = useReceiptQueue(eventId, mayWrite);
  const totals = expenseTotals(board, withFee);
  const checkCount = board.items.filter((item) => item.needsCheck).length;
  const owedCount = board.items.filter((item) => item.payer && !item.repaid).length;
  const shown = board.items.filter((item) =>
    filter === "check" ? item.needsCheck : filter === "owed" ? Boolean(item.payer && !item.repaid) : true,
  );
  const current = board.items.find((item) => item.id === selected) ?? null;

  return (
    <>
      <div className="expenses__tabs" role="tablist" aria-label="지출 보기">
        {(
          [
            ["receipts", "영수증"],
            ["settlement", "정산표"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className="expenses__tab" onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
        {tab === "settlement" ? (
          <span className="expenses__downloads">
            <a className="expenses__download" href={expenseSheetUrl(eventId)} download>
              엑셀로 내려받기
            </a>
            {board.items.some((item) => item.hasPhoto) ? (
              <a className="expenses__download" href={expensePhotosUrl(eventId)} download>
                영수증 사진 묶음
              </a>
            ) : null}
          </span>
        ) : null}
      </div>
      {tab === "settlement" ? (
        <Settlement eventId={eventId} board={board} mayWrite={mayWrite} withFee={withFee} />
      ) : (
        <div className={current ? "expenses__work expenses__work--open" : "expenses__work"}>
          <section className="expenses__receipts" aria-label="영수증">
            <Summary spent={totals.spent} budget={board.settings.budget} />
            {queue.items.length > 0 ? (
              <p className="expenses__queue" role="status">
                {queue.offline ? `${queue.items.length}장 기다리는 중` : `${queue.items.length}장 올리는 중`}
              </p>
            ) : null}
            {mayWrite ? <Toolbar eventId={eventId} queue={queue} /> : null}
            {board.items.length > 0 ? (
              <div className="expenses__filters" role="group" aria-label="보기">
                {(
                  [
                    ["all", `전체 ${board.items.length}`],
                    ...(checkCount > 0 ? [["check", `확인 필요 ${checkCount}`]] : []),
                    ...(owedCount > 0 ? [["owed", `돌려줄 돈 ${owedCount}`]] : []),
                  ] as [Filter, string][]
                ).map(([key, label]) => (
                  <button key={key} type="button" className="expenses__filter" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
            <ReceiptList eventId={eventId} items={shown} waiting={queue.items} sending={queue.sending} selected={selected} onOpen={setSelected} />
            {board.items.length === 0 && queue.items.length === 0 ? <p className="expenses__muted">아직 올린 영수증이 없어요.</p> : null}
          </section>
          {current ? (
            <Editor
              key={`${current.id}:${current.version}`}
              eventId={eventId}
              item={current}
              categories={board.categories}
              mayWrite={mayWrite}
              onClose={() => setSelected(null)}
            />
          ) : null}
        </div>
      )}
    </>
  );
}

function Summary({ spent, budget }: { spent: number; budget: number | null }) {
  const ratio = budget ? Math.min(1, spent / budget) : 0;
  return (
    <div className="expenses__summary">
      <p className="expenses__spent">{won(spent)}</p>
      {budget ? (
        <>
          <p className="expenses__budget">예산 {won(budget)}</p>
          <div className="expenses__bar" aria-hidden="true">
            <i style={{ width: `${Math.round(ratio * 100)}%` }} className={spent > budget ? "expenses__bar--over" : undefined} />
          </div>
        </>
      ) : null}
    </div>
  );
}

/** 영수증 찍기 opens the camera on a phone; on a wide screen 영수증 올리기 picks files (several at once). 직접 쓰기 is a row without a photo. */
function Toolbar({ eventId, queue }: { eventId: string; queue: ReceiptQueue }) {
  const queryClient = useQueryClient();
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState("");
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);

  async function picked(change: ChangeEvent<HTMLInputElement>) {
    const list = [...(change.target.files ?? [])];
    change.target.value = "";
    setError("");
    const failed = await queue.add(list);
    if (failed > 0) setError("읽을 수 없는 사진이에요.");
  }

  async function typed() {
    setTyping(true);
    try {
      const item = await addExpense(eventId, newClientId(), {});
      queryClient.setQueryData<ExpenseBoard>(queryKeys.expenseBoard(eventId), (old) => (old ? { ...old, items: [item, ...old.items] } : old));
      document.dispatchEvent(new CustomEvent("expenses:open", { detail: item.id }));
    } catch {
      setError("만들지 못했어요.");
    } finally {
      setTyping(false);
    }
  }

  return (
    <div className="expenses__tools">
      <input ref={camera} className="expenses__file" type="file" accept="image/*" capture="environment" onChange={picked} aria-hidden="true" tabIndex={-1} />
      <input ref={files} className="expenses__file" type="file" accept="image/*" multiple onChange={picked} aria-hidden="true" tabIndex={-1} />
      <button type="button" className="expenses__shoot" onClick={() => camera.current?.click()}>
        <CameraIcon />
        영수증 찍기
      </button>
      <span className="expenses__more">
        <Button type="button" variant="secondary" size={40} onClick={() => files.current?.click()}>
          <CameraIcon className="scene-icon" size={20} />
          영수증 올리기
        </Button>
        <Button type="button" variant="tertiary" size={40} loading={typing} onClick={typed}>
          직접 쓰기
        </Button>
      </span>
      {error ? (
        <p className="expenses__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ReceiptList({
  eventId,
  items,
  waiting,
  sending,
  selected,
  onOpen,
}: {
  eventId: string;
  items: Expense[];
  waiting: QueuedReceipt[];
  sending: string | null;
  selected: string | null;
  onOpen: (id: string) => void;
}) {
  useEffect(() => {
    const open = (event: Event) => onOpen(String((event as CustomEvent).detail));
    document.addEventListener("expenses:open", open);
    return () => document.removeEventListener("expenses:open", open);
  }, [onOpen]);
  const days = useMemo(() => byDay(items), [items]);
  return (
    <div className="expenses__days">
      {waiting.length > 0 ? (
        <section className="expenses__day" aria-label="올리기 전">
          <ul className="expenses__list">
            {[...waiting].reverse().map((item) => (
              <li key={item.clientId} className="expenses__row expenses__row--waiting">
                <img className="expenses__thumb" data-photo src={`data:${item.mediaType};base64,${item.data}`} alt="" />
                <span className="expenses__main">
                  <span className="expenses__store expenses__store--muted">{sending === item.clientId ? "읽는 중" : "올리기 전"}</span>
                  <span className="expenses__meta">{timeText(item.takenAt)}</span>
                </span>
                {sending === item.clientId ? <span className="expenses__spin" aria-label="읽는 중" /> : <span className="expenses__chip expenses__chip--wait">대기</span>}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {days.map(([day, rows]) => (
        <section key={day} className="expenses__day" aria-label={day ? dayText(day) : "날짜 없음"}>
          <h2 className="expenses__day-title">{day ? dayText(day) : "날짜 없음"}</h2>
          <ul className="expenses__list">
            {rows.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={item.id === selected ? "expenses__row expenses__row--selected" : "expenses__row"}
                  aria-current={item.id === selected || undefined}
                  onClick={() => onOpen(item.id)}
                >
                  {item.hasPhoto ? (
                    <img className="expenses__thumb" data-photo src={expensePhotoUrl(eventId, item.id)} alt="" loading="lazy" />
                  ) : (
                    <span className="expenses__thumb expenses__thumb--none" aria-hidden="true" />
                  )}
                  <span className="expenses__main">
                    <span className={item.store ? "expenses__store" : "expenses__store expenses__store--muted"}>{item.store ?? "가게 없음"}</span>
                    <span className="expenses__meta">
                      {item.needsCheck ? <span className="expenses__chip expenses__chip--check">확인 필요</span> : null}
                      {!item.needsCheck && item.category ? <span className="expenses__chip">{item.category}</span> : null}
                      {item.payer ? <span>{item.repaid ? `${item.payer} 돌려줌` : `${item.payer} 먼저 냄`}</span> : null}
                    </span>
                  </span>
                  <span className="expenses__amount">{item.amount === null ? "" : won(item.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** One receipt: the photo and what was paid. A sheet on a phone, a panel beside the list on a wide screen. */
function Editor({
  eventId,
  item,
  categories,
  mayWrite,
  onClose,
}: {
  eventId: string;
  item: Expense;
  categories: string[];
  mayWrite: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(item.amount === null ? "" : item.amount.toLocaleString("ko-KR"));
  const [spentOn, setSpentOn] = useState(item.spentOn ?? "");
  const [shop, setShop] = useState(item.store ?? "");
  const [category, setCategory] = useState(item.category ?? "");
  const [ownCategory, setOwnCategory] = useState(item.category !== null && !categories.includes(item.category));
  const [paidFirst, setPaidFirst] = useState(item.payer !== null);
  const [payer, setPayer] = useState(item.payer ?? "");
  const [repaid, setRepaid] = useState(item.repaid);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const parsed = parseWon(amount);
  const invalid = parsed === undefined || (paidFirst && payer.trim().length === 0);

  const replace = (next: Expense | null) =>
    queryClient.setQueryData<ExpenseBoard>(queryKeys.expenseBoard(eventId), (old) =>
      old ? { ...old, items: next ? old.items.map((row) => (row.id === next.id ? next : row)) : old.items.filter((row) => row.id !== item.id) } : old,
    );

  async function submit(form: FormEvent) {
    form.preventDefault();
    if (invalid) return;
    setSaving(true);
    setError("");
    try {
      const next = await saveExpense(
        eventId,
        item.id,
        {
          amount: parsed ?? null,
          spentOn: spentOn || null,
          store: shop.trim() || null,
          category: category.trim() || null,
          payer: paidFirst ? payer.trim() : null,
          repaid: paidFirst && repaid,
        },
        item.version,
      );
      replace(next);
      onClose();
    } catch (caught) {
      setError(isApiError(caught, "CONCURRENT_MODIFICATION") ? "다른 사람이 먼저 고쳤어요. 새로 불러왔어요." : "저장하지 못했어요.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenseBoard(eventId) });
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setSaving(true);
    try {
      await deleteExpense(eventId, item.id);
      replace(null);
      onClose();
    } catch {
      setError("지우지 못했어요.");
      setSaving(false);
    }
  }

  return (
    <>
      <div className="expenses__backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="expenses__editor" aria-label="영수증">
        <div className="expenses__editor-head">
          <h2>영수증</h2>
          <button type="button" className="expenses__close" aria-label="닫기" onClick={onClose}>
            ×
          </button>
        </div>
        {item.hasPhoto ? (
          <a className="expenses__photo" href={expensePhotoUrl(eventId, item.id)} target="_blank" rel="noreferrer">
            <img src={expensePhotoUrl(eventId, item.id)} alt="영수증 사진" />
          </a>
        ) : null}
        <form className="expenses__form" onSubmit={submit}>
          <div className="expenses__pair">
            <Field id="expense-amount" label="금액" check={item.needsCheck && item.amount === null}>
              <input
                id="expense-amount"
                value={amount}
                inputMode="numeric"
                placeholder="0"
                disabled={!mayWrite}
                aria-invalid={parsed === undefined || undefined}
                onChange={(change) => setAmount(change.target.value)}
              />
              <span className="event-create__unit" aria-hidden="true">
                원
              </span>
            </Field>
            <Field id="expense-day" label="날짜">
              <input id="expense-day" type="date" value={spentOn} disabled={!mayWrite} onChange={(change) => setSpentOn(change.target.value)} />
            </Field>
          </div>
          <Field id="expense-store" label="가게" check={item.needsCheck && !item.store}>
            <input id="expense-store" value={shop} maxLength={EXPENSE_STORE_MAX} disabled={!mayWrite} onChange={(change) => setShop(change.target.value)} />
          </Field>
          <fieldset className="expenses__group" disabled={!mayWrite}>
            <legend className="event-create__label">분류</legend>
            <div className="expenses__chips">
              {categories.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="expenses__pick"
                  aria-pressed={!ownCategory && category === name}
                  onClick={() => {
                    setOwnCategory(false);
                    setCategory(name);
                  }}
                >
                  {name}
                </button>
              ))}
              {ownCategory ? (
                <input
                  className="expenses__own"
                  aria-label="분류 이름"
                  value={category}
                  maxLength={EXPENSE_CATEGORY_MAX}
                  autoFocus
                  onChange={(change) => setCategory(change.target.value)}
                />
              ) : (
                <button
                  type="button"
                  className="expenses__pick"
                  aria-label="분류 직접 쓰기"
                  onClick={() => {
                    setOwnCategory(true);
                    setCategory("");
                  }}
                >
                  +
                </button>
              )}
            </div>
          </fieldset>
          <fieldset className="expenses__group" disabled={!mayWrite}>
            <legend className="event-create__label">낸 사람</legend>
            <div className="expenses__segment">
              <button type="button" aria-pressed={!paidFirst} onClick={() => setPaidFirst(false)}>
                행사 돈
              </button>
              <button type="button" aria-pressed={paidFirst} onClick={() => setPaidFirst(true)}>
                먼저 낸 사람
              </button>
            </div>
            {paidFirst ? (
              <div className="expenses__payer">
                <span className="event-create__control">
                  <input
                    aria-label="먼저 낸 사람 이름"
                    value={payer}
                    maxLength={EXPENSE_PAYER_MAX}
                    placeholder="이름"
                    onChange={(change) => setPayer(change.target.value)}
                  />
                </span>
                <Switch className="expenses__repaid" checked={repaid} onChange={setRepaid} label="돌려줌" aria-label="돌려줌" size="s" disabled={!mayWrite} />
              </div>
            ) : null}
          </fieldset>
          {error ? (
            <p className="expenses__error" role="alert">
              {error}
            </p>
          ) : null}
          {mayWrite ? (
            <div className="expenses__actions">
              <Button type="submit" variant="primary" size={48} loading={saving} disabled={invalid}>
                저장
              </Button>
              <Button type="button" variant="danger-text" size={40} disabled={saving} onClick={remove}>
                지우기
              </Button>
            </div>
          ) : null}
        </form>
      </aside>
    </>
  );
}

function Field({ id, label, check = false, children }: { id: string; label: string; check?: boolean; children: ReactNode }) {
  return (
    <div className="event-create__field">
      <label className="event-create__label" htmlFor={id}>
        {label}
      </label>
      <span className={check ? "event-create__control expenses__control--check" : "event-create__control"}>{children}</span>
    </div>
  );
}

/** 들어온 돈 · 나간 돈 · 남은 돈 · 돌려줄 돈, and the budget. */
function Settlement({ eventId, board, mayWrite, withFee }: { eventId: string; board: ExpenseBoard; mayWrite: boolean; withFee: boolean }) {
  const totals = expenseTotals(board, withFee);
  const left = totals.income - totals.spent;
  return (
    <div className="expenses__settle">
      <section className="expenses__card" aria-label="들어온 돈">
        <h2>들어온 돈</h2>
        {withFee ? (
          <div className="expenses__line">
            <span>
              회비 <span className="expenses__muted-inline">{board.fee.paidCount}명</span>
            </span>
            <b>{won(board.fee.received)}</b>
          </div>
        ) : null}
        <Incomes eventId={eventId} board={board} mayWrite={mayWrite} />
        <div className="expenses__line expenses__line--total">
          <span>합계</span>
          <span>{won(totals.income)}</span>
        </div>
      </section>
      <section className="expenses__card" aria-label="나간 돈">
        <h2>나간 돈</h2>
        {totals.byCategory.length === 0 ? <p className="expenses__muted">아직 없어요.</p> : null}
        {totals.byCategory.map(([name, sum]) => (
          <div key={name} className="expenses__line">
            <span>{name}</span>
            <b>{won(sum)}</b>
          </div>
        ))}
        <div className="expenses__line expenses__line--total">
          <span>
            합계 <span className="expenses__muted-inline">영수증 {board.items.length}장</span>
          </span>
          <span>{won(totals.spent)}</span>
        </div>
      </section>
      <div className="expenses__side">
        <section className="expenses__card expenses__card--left" aria-label="남은 돈">
          <p className="expenses__muted">남은 돈</p>
          <p className="expenses__left">{won(left)}</p>
        </section>
        {totals.owed.length > 0 ? (
          <section className="expenses__card" aria-label="돌려줄 돈">
            <h2>돌려줄 돈</h2>
            {totals.owed.map(([name, sum]) => (
              <div key={name} className="expenses__line">
                <span>{name}</span>
                <b>{won(sum)}</b>
              </div>
            ))}
          </section>
        ) : null}
        <Budget eventId={eventId} board={board} mayWrite={mayWrite} />
      </div>
    </div>
  );
}

/** Other incomes (교회 지원, 후원 …): one line each, + 더하기 adds one. */
function Incomes({ eventId, board, mayWrite }: { eventId: string; board: ExpenseBoard; mayWrite: boolean }) {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const parsed = parseWon(amount);

  async function save(incomes: ExpenseIncome[]) {
    setError("");
    try {
      const settings = await saveExpenseSettings(eventId, { budget: board.settings.budget, incomes }, board.settings.version);
      queryClient.setQueryData<ExpenseBoard>(queryKeys.expenseBoard(eventId), (old) => (old ? { ...old, settings } : old));
      return true;
    } catch {
      setError("저장하지 못했어요.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenseBoard(eventId) });
      return false;
    }
  }

  async function add(form: FormEvent) {
    form.preventDefault();
    if (!label.trim() || parsed === undefined || parsed === null) return;
    if (await save([...board.settings.incomes, { label: label.trim(), amount: parsed }])) {
      setAdding(false);
      setLabel("");
      setAmount("");
    }
  }

  return (
    <>
      {board.settings.incomes.map((income, index) => (
        <div key={`${income.label}-${index}`} className="expenses__line">
          <span>{income.label}</span>
          <span className="expenses__line-end">
            <b>{won(income.amount)}</b>
            {mayWrite ? (
              <button
                type="button"
                className="expenses__x"
                aria-label={`${income.label} 지우기`}
                onClick={() => void save(board.settings.incomes.filter((_, i) => i !== index))}
              >
                ×
              </button>
            ) : null}
          </span>
        </div>
      ))}
      {mayWrite && adding ? (
        <form className="expenses__income-form" onSubmit={add}>
          <span className="event-create__control">
            <input aria-label="수입 이름" value={label} maxLength={EXPENSE_INCOME_LABEL_MAX} placeholder="교회 지원" autoFocus onChange={(c) => setLabel(c.target.value)} />
          </span>
          <span className="event-create__control">
            <input aria-label="금액" value={amount} inputMode="numeric" placeholder="0" onChange={(c) => setAmount(c.target.value)} />
            <span className="event-create__unit" aria-hidden="true">
              원
            </span>
          </span>
          <Button type="submit" variant="primary" size={40} disabled={!label.trim() || parsed === undefined || parsed === null}>
            더하기
          </Button>
        </form>
      ) : mayWrite && board.settings.incomes.length < EXPENSE_INCOMES_MAX ? (
        <button type="button" className="expenses__line expenses__line--add" onClick={() => setAdding(true)}>
          + 더하기
        </button>
      ) : null}
      {error ? (
        <p className="expenses__error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

function Budget({ eventId, board, mayWrite }: { eventId: string; board: ExpenseBoard; mayWrite: boolean }) {
  const queryClient = useQueryClient();
  const stored = board.settings.budget;
  const [text, setText] = useState(stored === null ? "" : stored.toLocaleString("ko-KR"));
  const [error, setError] = useState("");
  const parsed = parseWon(text);
  const changed = parsed !== undefined && (parsed ?? null) !== stored;

  async function submit(form: FormEvent) {
    form.preventDefault();
    if (!changed) return;
    setError("");
    try {
      const settings = await saveExpenseSettings(eventId, { budget: parsed ?? null, incomes: board.settings.incomes }, board.settings.version);
      queryClient.setQueryData<ExpenseBoard>(queryKeys.expenseBoard(eventId), (old) => (old ? { ...old, settings } : old));
    } catch {
      setError("저장하지 못했어요.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenseBoard(eventId) });
    }
  }

  return (
    <form className="expenses__card expenses__budget-form" aria-label="예산" onSubmit={submit}>
      <label className="event-create__label" htmlFor="expense-budget">
        예산
      </label>
      <div className="expenses__budget-row">
        <span className="event-create__control">
          <input id="expense-budget" value={text} inputMode="numeric" placeholder="0" disabled={!mayWrite} onChange={(c) => setText(c.target.value)} />
          <span className="event-create__unit" aria-hidden="true">
            원
          </span>
        </span>
        {mayWrite && changed ? (
          <Button type="submit" variant="primary" size={40}>
            저장
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="expenses__error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

// ---- the queue on this phone ----

type ReceiptQueue = {
  items: QueuedReceipt[];
  sending: string | null;
  offline: boolean;
  /** Puts the photos in the queue; the answer is how many could not be read. */
  add: (files: File[]) => Promise<number>;
};

const RETRY_MS = 15_000;

/**
 * Sends the queued photos one at a time, oldest first, while the phone is online. A photo leaves the queue once
 * the server answers with its row (the same `clientId` again returns the same row, so a reply lost on the way
 * costs nothing). A network failure or a 5xx waits for the signal or {@link RETRY_MS}; a refusal the photo can
 * never pass (400, 403, 409) drops it.
 */
function useReceiptQueue(eventId: string, enabled: boolean): ReceiptQueue {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<QueuedReceipt[]>([]);
  const [sending, setSending] = useState<string | null>(null);
  const [offline, setOffline] = useState(typeof navigator !== "undefined" && navigator.onLine === false);
  const running = useRef(false);

  const refresh = useCallback(() => {
    void queued(eventId).then(setItems);
  }, [eventId]);

  const drain = useCallback(async () => {
    if (running.current || !enabled) return;
    running.current = true;
    try {
      for (;;) {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          setOffline(true);
          return;
        }
        const next = (await queued(eventId))[0];
        if (!next) return;
        setSending(next.clientId);
        try {
          const row = await addReceipt(eventId, next.clientId, { mediaType: next.mediaType, data: next.data });
          queryClient.setQueryData<ExpenseBoard>(queryKeys.expenseBoard(eventId), (old) =>
            old ? { ...old, items: [row, ...old.items.filter((item) => item.id !== row.id)] } : old,
          );
          await dequeue(next.clientId);
          setOffline(false);
        } catch (caught) {
          if (isApiError(caught) && caught.status >= 400 && caught.status < 500 && caught.status !== 429) {
            await dequeue(next.clientId);
            continue;
          }
          setOffline(true);
          window.setTimeout(() => void drain(), RETRY_MS);
          return;
        } finally {
          setSending(null);
        }
      }
    } finally {
      running.current = false;
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenseBoard(eventId) });
    }
  }, [enabled, eventId, queryClient]);

  useEffect(() => {
    refresh();
    void drain();
    const off = onQueueChange(refresh);
    const online = () => {
      setOffline(false);
      void drain();
    };
    window.addEventListener("online", online);
    return () => {
      off();
      window.removeEventListener("online", online);
    };
  }, [drain, refresh]);

  const add = useCallback(
    async (files: File[]) => {
      let failed = 0;
      for (const file of files) {
        const data = await shrink(file);
        if (!data) {
          failed += 1;
          continue;
        }
        await enqueue({ clientId: newClientId(), eventId, mediaType: "image/jpeg", data, takenAt: Date.now() });
      }
      void drain();
      return failed;
    },
    [drain, eventId],
  );

  return { items, sending, offline, add };
}

// ---- words ----

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function byDay(items: Expense[]): [string, Expense[]][] {
  const days = new Map<string, Expense[]>();
  for (const item of items) {
    const key = item.spentOn ?? "";
    days.set(key, [...(days.get(key) ?? []), item]);
  }
  return [...days].sort(([a], [b]) => (a === b ? 0 : a === "" ? -1 : b === "" ? 1 : a < b ? 1 : -1));
}

/** "2월 26일 (금)". */
function dayText(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const weekday = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay();
  return `${Number(match[2])}월 ${Number(match[3])}일 (${WEEKDAYS[weekday]})`;
}

/** "오후 3:42". */
function timeText(at: number): string {
  return new Date(at).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
}

function CameraIcon({ className, size = 24 }: { className?: string; size?: number }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}
