import type { ReactNode } from "react";
import { Link } from "react-router";
import type { AskRow, AskTo, AskTurn } from "../api/ask";
import { AskChange } from "./AskChange";
import type { Ask } from "./askContext";
import { AskNext } from "./AskNext";
import { askPlace } from "./askPlaces";
import { AskSheetAnswer } from "./AskSheetAnswer";
import { useSay } from "./eventWordsContext";
import { ChevronRightIcon } from "./Icon";

/** Rows a long list shows until "모두 보기". */
const ROWS_SHOWN = 5;

/** One answer of AI에게 묻기 (DEC-193). The server wrote the words and counted the numbers. */
export function AskAnswerView({
  ask,
  eventId,
  turn,
  mayChange,
  onGo,
}: {
  ask: Ask;
  eventId: string;
  turn: AskTurn;
  mayChange: boolean;
  /** Called as a link opens another screen. */
  onGo?: () => void;
}) {
  const { answer } = turn;
  if (answer.kind === "SHEET") return <AskSheetAnswer ask={ask} turn={turn} onGo={onGo} />;
  return (
    <div className="ask-turn__answer">
      {answer.say ? <p className="ask-turn__say">{answer.say}</p> : null}
      {answer.kind === "CHANGE" && answer.change ? (
        <AskChange ask={ask} eventId={eventId} turn={turn} answered={answer.change} mayChange={mayChange} onGo={onGo} />
      ) : null}
      {answer.kind === "NEXT" && answer.steps.length > 0 ? <AskNext eventId={eventId} steps={answer.steps} onGo={onGo} /> : null}
      {answer.fact ? (
        <Go eventId={eventId} to={answer.to} onGo={onGo} className="ask-turn__card ask-turn__fact">
          <span>
            <strong>{answer.fact.value}</strong>
            {answer.fact.label}
          </span>
          {answer.fact.meta ? <small>{answer.fact.meta}</small> : null}
        </Go>
      ) : null}
      {answer.cards.map((card, index) => (
        <div key={index} className="ask-turn__card">
          <Go eventId={eventId} to={card.to} onGo={onGo} className="ask-turn__link ask-turn__link--head">
            <span className="ask-turn__name">{card.title}</span>
          </Go>
          <dl className="ask-turn__lines">
            {card.lines.map((line, at) => (
              <div key={at}>
                <dt>{line.label}</dt>
                <dd>{line.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      {answer.rows.length > 0 ? (
        <Rows
          eventId={eventId}
          rows={answer.rows}
          to={answer.to}
          all={ask.unfolded.has(turn.turnId)}
          onAll={() => ask.unfold(turn.turnId)}
          onGo={onGo}
        />
      ) : null}
      {answer.table ? (
        <div className="ask-turn__card">
          <table className="ask-turn__table">
            <thead>
              <tr>
                {answer.table.head.map((cell, index) => (
                  <th key={index} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {answer.table.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, at) => (
                    <td key={at}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <ScreenLink eventId={eventId} to={answer.to} onGo={onGo} />
        </div>
      ) : null}
    </div>
  );
}

function Rows({
  eventId,
  rows,
  to,
  all,
  onAll,
  onGo,
}: {
  eventId: string;
  rows: AskRow[];
  to: AskTo | null;
  all: boolean;
  onAll: () => void;
  onGo?: () => void;
}) {
  // One hidden behind a button would take the button's own place.
  const folded = !all && rows.length > ROWS_SHOWN + 1;
  return (
    <div className="ask-turn__card">
      <ul className="ask-turn__rows">
        {(folded ? rows.slice(0, ROWS_SHOWN) : rows).map((row, index) => (
          <li key={index}>
            <Go eventId={eventId} to={row.to} onGo={onGo} className="ask-turn__link">
              <span className="ask-turn__name">{row.title}</span>
              {row.meta ? <span className={row.late ? "ask-turn__meta ask-turn__meta--late" : "ask-turn__meta"}>{row.meta}</span> : null}
            </Go>
          </li>
        ))}
      </ul>
      {folded ? (
        <button type="button" className="ask-turn__link ask-turn__link--more" onClick={onAll}>
          모두 보기
        </button>
      ) : (
        <ScreenLink eventId={eventId} to={to} onGo={onGo} />
      )}
    </div>
  );
}

function ScreenLink({ eventId, to, onGo }: { eventId: string; to: AskTo | null; onGo?: () => void }) {
  const t = useSay();
  const place = askPlace(eventId, to);
  if (!place) return null;
  return (
    <Link className="ask-turn__link ask-turn__link--more" to={place.href} onClick={onGo}>
      {t(place.name)}
      <ChevronRightIcon size={16} />
    </Link>
  );
}

/** A link to the screen that shows it, or plain words when there is none. */
function Go({
  eventId,
  to,
  onGo,
  className,
  children,
}: {
  eventId: string;
  to: AskTo | null;
  onGo?: () => void;
  className: string;
  children: ReactNode;
}) {
  const place = askPlace(eventId, to);
  if (!place) return <div className={className}>{children}</div>;
  return (
    <Link className={`${className} ask-turn__go`} to={place.href} onClick={onGo}>
      {children}
      <ChevronRightIcon size={16} />
    </Link>
  );
}
