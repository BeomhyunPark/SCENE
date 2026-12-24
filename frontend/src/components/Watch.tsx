import { useEffect, useState, type ReactNode } from "react";
import searchIcon from "../assets/icon-search.svg";
import type { WatchEvent, WatchFailure, WatchNewcomer, WatchSpace, WatchView } from "../api/watch";
import { useApplyOperatorTheme } from "../operatorTheme";
import { ChoiceChips } from "./ChoiceChips";
import { eventDateRange, formatPublishedAt, lifecycleLabel } from "./eventFormat";
import { LastActive } from "./LastActive";
import { WatchAccessLog } from "./WatchAccessLog";
import { WatchActivity } from "./WatchActivity";
import { WatchDeletion, WatchSpaceDelete } from "./WatchDeletion";
import { watchAttention, type Attention } from "./watchAttention";
import { agoLabel, aiLabel, featureUse } from "./watchLabels";
import { WATCH_STEPS, eventSteps, matchesWatch, spaceStage, stageLabel } from "./watchSteps";
import "./Watch.css";

const ALL = "all";
const NEWCOMERS = "newcomers";
const NO_SPACE = "조직 만들기 전";

/**
 * 조직 현황 (#1390, #1392): what to look at now comes first, then every organization, then what is used.
 * Only the app's owner reaches it, by an address no screen links to. People's names come masked. 삭제 요청 (#1394)
 * is the one place that changes anything.
 */
export function Watch({ view, watchKey }: { view: WatchView; watchKey: string }) {
  useApplyOperatorTheme();
  const now = useNow();
  const attention = watchAttention(view, now);

  return (
    <main className="watch">
      <h1 className="watch__title">조직 현황</h1>
      <section className="watch__section watch__section--now" aria-labelledby="watch-now">
        <h2 id="watch-now" className="watch__section-title">
          챙길 곳 {attention.length}
        </h2>
        {attention.length === 0 ? (
          <p className="watch__facts">지금은 없어요.</p>
        ) : (
          <ul className="watch__panel">
            {attention.map((item) => (
              <AttentionRow key={attentionKey(item)} item={item} now={now} watchKey={watchKey} />
            ))}
          </ul>
        )}
      </section>
      <Spaces spaces={view.spaces} newcomers={view.newcomers} watchKey={watchKey} />
      <div className="watch__section watch__section--use">
        <WatchDeletion watchKey={watchKey} />
        <AiUse ai={view.ai} />
        <section aria-labelledby="watch-features">
          <h2 id="watch-features" className="watch__section-title">
            켠 기능
          </h2>
          <ul className="watch__panel watch__counts">
            {featureUse(view.features).map(({ label, events }) => (
              <li key={label} className={events === 0 ? "watch__count watch__count--none" : "watch__count"}>
                <span>{label}</span>
                <span>행사 {events}개</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <WatchAccessLog watchKey={watchKey} />
    </main>
  );
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function attentionKey(item: Attention): string {
  if (item.kind === "error") return item.failure.errorId;
  if (item.kind === "space") return item.space.spaceId;
  return `${item.newcomer.signedUpAt} ${item.newcomer.name}`;
}

function AttentionRow({ item, now, watchKey }: { item: Attention; now: number; watchKey: string }) {
  const error = item.kind === "error";
  const spaceId = item.kind === "error" ? item.failure.spaceId : item.kind === "space" ? item.space.spaceId : null;
  const name = item.kind === "error" ? (item.failure.spaceName ?? "조직 없음") : item.kind === "space" ? item.space.name : item.newcomer.name;
  return (
    <li className="watch__now">
      <Expandable spaceId={spaceId} watchKey={watchKey} className="watch__now-row">
        <span className={error ? "watch__tag watch__tag--error" : "watch__tag"}>{error ? "오류" : "멈춤"}</span>
        <span className="watch__now-main">
          <span className="watch__now-name">{name}</span>
          {item.kind === "error" ? (
            <FailureFacts failure={item.failure} />
          ) : (
            <span className="watch__facts">{item.kind === "space" ? stageLabel(spaceStage(item.space)) : NO_SPACE}</span>
          )}
        </span>
        <span className="watch__facts watch__now-at">{agoLabel(item.at, now)}</span>
      </Expandable>
    </li>
  );
}

function FailureFacts({ failure }: { failure: WatchFailure }) {
  const where = `${failure.method} ${failure.route.replace(/^\/api\/v1/, "")}`;
  return (
    <>
      <span className="watch__facts">{[failure.eventName, failure.error, failure.times > 1 ? `${failure.times}번` : ""].filter(Boolean).join(" · ")}</span>
      <span className="watch__code">{[where, failure.place].filter(Boolean).join("  ")}</span>
    </>
  );
}

/** A row that opens the organization's activity under it. Without an organization there is nothing to open. */
function Expandable({ spaceId, watchKey, className, children }: { spaceId: string | null; watchKey: string; className: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!spaceId) return <div className={className}>{children}</div>;
  return (
    <>
      <button type="button" className={`${className} watch__open`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {children}
      </button>
      {open ? <WatchActivity spaceId={spaceId} watchKey={watchKey} /> : null}
    </>
  );
}

function Spaces({ spaces, newcomers, watchKey }: { spaces: WatchSpace[]; newcomers: WatchNewcomer[]; watchKey: string }) {
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState(ALL);
  const found = spaces.filter((space) => matchesWatch(space, query));
  const stages = Array.from({ length: WATCH_STEPS.length + 1 }, (_, value) => ({
    value: String(value),
    count: found.filter((space) => spaceStage(space) === value).length,
  })).filter(({ value, count }) => count > 0 || value === stage);
  const shown = stage === ALL ? found : found.filter((space) => String(spaceStage(space)) === stage);

  return (
    <section className="watch__section watch__section--spaces" aria-labelledby="watch-spaces">
      <h2 id="watch-spaces" className="watch__section-title">
        조직
      </h2>
      <div className="watch__search">
        <img className="watch__search-icon" src={searchIcon} alt="" width={20} height={20} />
        <input
          className="watch__search-input"
          type="search"
          aria-label="조직, 행사 이름"
          placeholder="조직, 행사 이름"
          autoComplete="off"
          value={query}
          onChange={(change) => setQuery(change.target.value)}
        />
      </div>
      <ChoiceChips
        aria-label="멈춘 곳"
        value={stage}
        onChange={setStage}
        options={[
          { value: ALL, label: `전체 ${found.length}` },
          ...(newcomers.length > 0 || stage === NEWCOMERS ? [{ value: NEWCOMERS, label: `${NO_SPACE} ${newcomers.length}` }] : []),
          ...stages.map(({ value, count }) => ({ value, label: `${stageLabel(Number(value))} ${count}` })),
        ]}
      />
      {stage === NEWCOMERS ? (
        <ul className="watch__panel">
          {newcomers.map((newcomer) => (
            <li key={`${newcomer.signedUpAt} ${newcomer.name}`} className="watch__newcomer">
              <span className="watch__now-main">
                <span className="watch__now-name">{newcomer.name}</span>
                <span className="watch__facts">{formatPublishedAt(newcomer.signedUpAt)} 가입</span>
              </span>
              <LastActive at={newcomer.lastActiveAt} />
            </li>
          ))}
        </ul>
      ) : shown.length === 0 ? (
        <p className="watch__facts" role="status">
          찾는 조직이 없어요.
        </p>
      ) : (
        <ul className="watch__spaces">
          {shown.map((space) => (
            <SpaceCard key={space.spaceId} space={space} watchKey={watchKey} />
          ))}
        </ul>
      )}
    </section>
  );
}

function SpaceCard({ space, watchKey }: { space: WatchSpace; watchKey: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="watch__space">
      <div className="watch__space-head">
        <h3 className="watch__space-name">
          <button type="button" className="watch__open watch__space-open" aria-expanded={open} onClick={() => setOpen(!open)}>
            {space.name}
          </button>
        </h3>
        <LastActive at={space.lastActiveAt} />
      </div>
      <p className="watch__facts">
        {[
          space.ownerNames.join(", "),
          `멤버 ${space.memberCount}명`,
          space.aiCalls > 0 ? `AI ${space.aiCalls}번 약 ${usd(space.aiCostUsd)}` : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {open ? (
        <>
          <WatchActivity spaceId={space.spaceId} watchKey={watchKey} />
          <WatchSpaceDelete watchKey={watchKey} spaceId={space.spaceId} name={space.name} />
        </>
      ) : null}
      {space.events.length > 0 ? (
        <ul className="watch__events">
          {space.events.map((event) => (
            <EventRow key={event.eventId} event={event} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function EventRow({ event }: { event: WatchEvent }) {
  return (
    <li className="watch__event">
      <div className="watch__event-main">
        <span className="watch__event-name">{event.name}</span>
        <span className="watch__facts">{[eventDateRange(event), lifecycleLabel(event.lifecycleStatus)].filter(Boolean).join(" · ")}</span>
      </div>
      <ol className="watch__steps">
        {eventSteps(event).map((step) => (
          <li key={step.label} className={step.done ? "watch__step watch__step--done" : "watch__step"}>
            {step.label}
            <span className="watch__sr-only">{step.done ? " 함" : " 안 함"}</span>
          </li>
        ))}
      </ol>
    </li>
  );
}

function AiUse({ ai }: { ai: WatchView["ai"] }) {
  const cost = ai.reduce((sum, use) => sum + use.costUsd, 0);
  return (
    <section aria-labelledby="watch-ai">
      <h2 id="watch-ai" className="watch__section-title">
        이번 달 AI 약 {usd(cost)}
      </h2>
      {ai.length > 0 ? (
        <ul className="watch__panel watch__counts">
          {ai.map((use) => (
            <li key={use.feature} className="watch__count">
              <span>{aiLabel(use.feature)}</span>
              <span>
                {use.calls}번 · {usd(use.costUsd)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function usd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}
