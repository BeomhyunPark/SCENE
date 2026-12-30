import { useQuery } from "@tanstack/react-query";
import { Fragment, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { getApplicationSummary } from "../api/applicationSummary";
import { enabledFeatures } from "../api/eventFeatures";
import { getEventOverview } from "../api/eventOverview";
import { getEventReport } from "../api/eventReport";
import type { EventDetail } from "../api/events";
import { getExpenseBoard } from "../api/expenses";
import { won } from "../api/fees";
import { getMyPermissions } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getRetrospective } from "../api/retrospective";
import { getMe } from "../api/session";
import { getSurveyResults, type SurveyQuestionResult, type SurveyResults } from "../api/survey";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { eventContext, formatKoreanDate, formatSceneDate } from "./eventFormat";
import { moneySides, type Side, type Sides } from "./eventReportMoney";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { localDate } from "./participant/scheduleNow";
import { RetryButton } from "./RetryButton";
import "./ChoiceChips.css";
import "./EventReport.css";

type Part = "people" | "money" | "survey" | "retrospective";
const PART_LABEL: Record<Part, string> = { people: "참가 인원", money: "수입·지출", survey: "설문", retrospective: "평가" };

/**
 * 결과 보고서 (DEC-183): what an ended event leaves for the church on A4, from what the event already holds.
 * Numbers and the retrospective only, no participant's name. A part with nothing in it is not there, and
 * the money part needs FINANCE_READ. 인쇄 opens the browser's print dialog, which also saves a PDF.
 */
export function EventReport() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <ReportBody event={event} spaceName={spaceName} />}</EventScreen>;
}

/** "2026년 12월 18일 – 20일"; days apart are listed as the app lists them elsewhere. */
function period(event: EventDetail): string {
  const { startDate, endDate } = event;
  if (event.dates?.length || !startDate || !endDate || startDate === endDate) return eventContext({ ...event, place: null });
  const start = startDate.split("-").map(Number);
  const end = endDate.split("-").map(Number);
  const till = `${end[2]}일`;
  if (start[0] !== end[0]) return `${formatKoreanDate(startDate)} – ${formatKoreanDate(endDate)}`;
  return `${formatKoreanDate(startDate)} – ${start[1] === end[1] ? till : `${end[1]}월 ${till}`}`;
}

function ReportBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const closed = event.lifecycleStatus === "ENDED" || event.lifecycleStatus === "ARCHIVED";
  return (
    <OperatorShell
      title="결과 보고서"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${eventId}`}
      framed
      leading={<BackLink to={`/events/${eventId}/retrospective`} label="회고" />}
    >
      <div className="event-report">{closed ? <Report event={event} /> : <p>행사를 종료한 뒤에 볼 수 있어요.</p>}</div>
    </OperatorShell>
  );
}

function Report({ event }: { event: EventDetail }) {
  const eventId = event.eventId;
  const features = enabledFeatures(event);
  const withFee = features.has("fees");
  const withExpenses = features.has("expenses");
  const [today] = useState(() => localDate(Date.now()));
  const [hidden, setHidden] = useState<ReadonlySet<Part>>(new Set());
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    // An organization OWNER·ADMIN who does not operate the event has no permissions to read: no money part.
    retry: false,
  });
  const mayReadMoney = permissions.data?.effective.includes("FINANCE_READ") ?? false;
  const withMoney = mayReadMoney && (withFee || withExpenses);
  const counts = useQuery({ queryKey: queryKeys.eventReport(eventId), queryFn: ({ signal }) => getEventReport(eventId, signal) });
  const overview = useQuery({ queryKey: queryKeys.eventOverview(eventId), queryFn: ({ signal }) => getEventOverview(eventId, signal) });
  const applications = useQuery({
    queryKey: queryKeys.applicationSummary(eventId),
    queryFn: ({ signal }) => getApplicationSummary(eventId, signal),
  });
  const board = useQuery({
    queryKey: queryKeys.expenseBoard(eventId),
    queryFn: ({ signal }) => getExpenseBoard(eventId, signal),
    enabled: withMoney,
  });
  const survey = useQuery({ queryKey: queryKeys.surveyResults(eventId), queryFn: ({ signal }) => getSurveyResults(eventId, signal) });
  const retrospective = useQuery({
    queryKey: queryKeys.retrospective(eventId),
    queryFn: ({ signal }) => getRetrospective(eventId, signal),
  });

  // All or nothing: a report with a part silently missing would go out as if it were whole.
  const reads = [counts, overview, applications, survey, retrospective, ...(withMoney ? [board] : [])];
  const failed = reads.filter((read) => read.isError && !read.data);
  if (failed.length > 0) {
    return (
      <div className="event-report__failed">
        <p role="alert">불러오지 못했어요.</p>
        <RetryButton onClick={() => Promise.all(failed.map((read) => reloadQuery(read)))}>다시 시도</RetryButton>
      </div>
    );
  }
  if (permissions.isPending || reads.some((read) => !read.data)) return <p role="status">불러오는 중이에요.</p>;

  const cleared = counts.data!.peopleCleared;
  const parts: [Part, ReactNode][] = [];
  if (counts.data!.applied > 0) {
    // The answers go with the people, so after 개인정보 삭제 the split would cover only whoever came later.
    const gender = cleared ? [] : (applications.data!.gender?.options ?? []).filter((option) => option.count > 0);
    parts.push([
      "people",
      <People key="people" applied={counts.data!.applied} gender={gender} attended={features.has("checkin") ? counts.data!.attended : 0} />,
    ]);
  }
  if (withMoney) {
    const sides = moneySides(board.data!, { withFee, withExpenses, cleared });
    if (sides) parts.push(["money", <Money key="money" {...sides} />]);
  }
  if (survey.data!.responseCount > 0) parts.push(["survey", <Survey key="survey" results={survey.data!} />]);
  if (retrospective.data!.text.trim()) {
    parts.push(["retrospective", <Retrospective key="retrospective" text={retrospective.data!.text} />]);
  }

  function toggle(part: Part) {
    setHidden((current) => {
      const next = new Set(current);
      if (!next.delete(part)) next.add(part);
      return next;
    });
  }

  const facts: [string, string | null | undefined][] = [
    ["일시", period(event)],
    ["장소", event.place],
    ["주관", event.spaceName],
    ["대상", overview.data!.audience],
    ["목적", overview.data!.purpose],
  ];
  return (
    <>
      <div className="event-report__bar">
        <div className="scene-chips" role="group" aria-label="보고서에 넣을 내용">
          {parts.map(([part]) => (
            <button
              key={part}
              type="button"
              className="scene-chips__chip scene-press scene-press--chip"
              aria-pressed={!hidden.has(part)}
              onClick={() => toggle(part)}
            >
              {PART_LABEL[part]}
            </button>
          ))}
        </div>
        <Button variant="primary" size={40} onClick={() => window.print()}>
          인쇄·PDF 저장
        </Button>
      </div>
      <article className="event-report__paper" aria-label="결과 보고서">
        <header className="event-report__head">
          <h2>{event.name} 결과 보고서</h2>
          <p>작성일 {formatSceneDate(today)}</p>
        </header>
        <table className="event-report__facts">
          <tbody>
            {facts.map(([label, value]) =>
              value ? (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{value}</td>
                </tr>
              ) : null,
            )}
          </tbody>
        </table>
        {parts
          .filter(([part]) => !hidden.has(part))
          .map(([part, body], index) => (
            <section key={part} className={`event-report__part event-report__part--${part}`} aria-label={PART_LABEL[part]}>
              <h3>
                {index + 1}. {PART_LABEL[part]}
              </h3>
              {body}
            </section>
          ))}
      </article>
    </>
  );
}

/** 참석 is the arrival check-ins; with none recorded the row is left out, as "0명" would read as nobody came. */
function People({ applied, gender, attended }: { applied: number; gender: { label: string; count: number }[]; attended: number }) {
  const split = gender.map((option) => `${option.label} ${option.count}명`).join(" · ");
  return (
    <table className="event-report__facts">
      <tbody>
        <tr>
          <th scope="row">신청</th>
          <td>
            {applied.toLocaleString("ko-KR")}명{split ? ` (${split})` : ""}
          </td>
        </tr>
        {attended > 0 ? (
          <tr>
            <th scope="row">참석</th>
            <td>{attended.toLocaleString("ko-KR")}명</td>
          </tr>
        ) : null}
      </tbody>
    </table>
  );
}

function Money({ income, spent, budget }: Sides) {
  const sides = [
    { label: "수입", side: income, last: income && spent ? (["잔액", income.sum - spent.sum] as const) : null },
    { label: "지출", side: spent, last: budget === null ? null : (["예산", budget] as const) },
  ].filter((entry): entry is typeof entry & { side: Side } => entry.side !== null);
  const rows = Math.max(...sides.map(({ side }) => side.rows.length));
  const cells = (line: readonly [string, number] | null | undefined, key: string) => (
    <Fragment key={key}>
      <td>{line?.[0]}</td>
      <td className="event-report__won">{line ? won(line[1]) : null}</td>
    </Fragment>
  );
  return (
    <table className="event-report__money">
      <thead>
        <tr>
          {sides.map(({ label }) => (
            <th key={label} scope="colgroup" colSpan={2}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: rows }, (_, index) => (
          <tr key={index}>{sides.map(({ label, side }) => cells(side.rows[index], label))}</tr>
        ))}
        <tr className="event-report__sum">{sides.map(({ label, side }) => cells(["합계", side.sum], label))}</tr>
      </tbody>
      {sides.some(({ last }) => last) ? (
        <tfoot>
          <tr>{sides.map(({ label, last }) => cells(last, label))}</tr>
        </tfoot>
      ) : null}
    </table>
  );
}

/** Choice and yes-no questions as one line each; what people typed is left out, as it may name someone. */
function Survey({ results }: { results: SurveyResults }) {
  const lines = results.questions.flatMap((question) => {
    const text = answerLine(question);
    return text ? [[question.fieldId, question.label, text] as const] : [];
  });
  return (
    <table className="event-report__facts event-report__survey">
      <tbody>
        <tr>
          <th scope="row">응답</th>
          <td>{results.responseCount}명</td>
        </tr>
        {lines.map(([id, label, text]) => (
          <tr key={id}>
            <th scope="row">{label}</th>
            <td>{text}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function answerLine(question: SurveyQuestionResult): string | null {
  if (question.answered === 0) return null;
  const share = (count: number) => `${Math.round((count * 100) / question.answered)}%`;
  if (question.yes !== null && question.no !== null) return `예 ${share(question.yes)} · 아니요 ${share(question.no)}`;
  if (!question.options) return null;
  const scores = question.options.map((option) => Number(option.label));
  if (question.answerType === "SINGLE_CHOICE" && scores.every((score) => Number.isInteger(score))) {
    const counted = question.options.reduce((sum, option) => sum + option.count, 0);
    if (counted === 0) return null;
    const total = question.options.reduce((sum, option, index) => sum + option.count * scores[index], 0);
    return `${Math.max(...scores)}점 만점에 평균 ${(total / counted).toFixed(1)}점`;
  }
  return question.options
    .filter((option) => option.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((option) => `${option.label} ${option.count}명`)
    .join(" · ");
}

const HEADING = /^[\s#*\d.)-]*(잘된 점|잘한 점|좋았던 점|아쉬운 점|아쉬웠던 점|다음에는|다음에)[\s:*]*$/;

/** The retrospective as written; the draft's three headings stand out. */
function Retrospective({ text }: { text: string }) {
  return (
    <div className="event-report__text">
      {text
        .trim()
        .split(/\n+/)
        .map((line, index) => {
          const heading = HEADING.exec(line);
          if (heading) return <h4 key={index}>{heading[1]}</h4>;
          const item = /^\s*[-•·]\s*(.+)$/.exec(line);
          return (
            <p key={index} className={item ? "event-report__item" : undefined}>
              {item ? item[1] : line}
            </p>
          );
        })}
    </div>
  );
}
