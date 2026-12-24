import { useState } from "react";
import searchIcon from "../assets/icon-search.svg";
import type { WatchEvent, WatchSpace } from "../api/watch";
import { useApplyOperatorTheme } from "../operatorTheme";
import { ChoiceChips } from "./ChoiceChips";
import { eventDateRange, lifecycleLabel } from "./eventFormat";
import { LastActive } from "./LastActive";
import { WATCH_STEPS, eventSteps, matchesWatch, spaceStage, stageLabel } from "./watchSteps";
import "./Watch.css";

const ALL = "all";

/**
 * 조직 현황 (#1390): every organization, where it stopped, when it last came in and what its AI cost.
 * Only the app's owner reaches it, by an address no screen links to. Read-only.
 */
export function Watch({ spaces }: { spaces: WatchSpace[] }) {
  useApplyOperatorTheme();
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState(ALL);
  const found = spaces.filter((space) => matchesWatch(space, query));
  const stages = Array.from({ length: WATCH_STEPS.length + 1 }, (_, value) => ({
    value: String(value),
    count: found.filter((space) => spaceStage(space) === value).length,
  })).filter(({ value, count }) => count > 0 || value === stage);
  const shown = stage === ALL ? found : found.filter((space) => String(spaceStage(space)) === stage);
  const cost = spaces.reduce((sum, space) => sum + space.aiCostUsd, 0);

  return (
    <main className="watch">
      <header className="watch__head">
        <h1 className="watch__title">조직 현황</h1>
        <p className="watch__cost">이번 달 AI 약 {usd(cost)}</p>
      </header>
      <div className="watch__search">
        <img className="watch__search-icon" src={searchIcon} alt="" width={20} height={20} />
        <input
          className="watch__search-input"
          type="search"
          aria-label="조직, 대표, 행사 이름"
          placeholder="조직, 대표, 행사 이름"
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
          ...stages.map(({ value, count }) => ({ value, label: `${stageLabel(Number(value))} ${count}` })),
        ]}
      />
      {shown.length === 0 ? (
        <p className="watch__none" role="status">
          찾는 조직이 없어요.
        </p>
      ) : (
        <ul className="watch__spaces">
          {shown.map((space) => (
            <SpaceCard key={space.spaceId} space={space} />
          ))}
        </ul>
      )}
    </main>
  );
}

function SpaceCard({ space }: { space: WatchSpace }) {
  return (
    <li className="watch__space">
      <div className="watch__space-head">
        <h2 className="watch__space-name">{space.name}</h2>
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

function usd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}
