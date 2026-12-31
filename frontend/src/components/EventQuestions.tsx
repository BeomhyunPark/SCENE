import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import {
  addFaq,
  answerQuestion,
  deleteFaq,
  draftAnswer,
  FAQ_QUESTION_MAX,
  getQuestionBoard,
  QUESTION_BODY_MAX,
  saveFaq,
  type DraftSource,
  type Faq,
  type OperatorQuestion,
  type QuestionBoard,
} from "../api/questions";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { AiButton } from "./AiButton";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "./aiCredits";
import { Button } from "./Button";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { RetryButton } from "./RetryButton";
import { SegmentedControl } from "./SegmentedControl";
import { sentenceLines } from "./sentenceLines";
import { noticeStamp } from "./notices/noticeCopy";
import { NoticeText } from "./notices/NoticeText";
import "./notices/Notices.css";
import "./EventCreate.css";
import "./EventQuestions.css";

type View = "waiting" | "answered" | "faqs";

/**
 * 질문 (DEC-157, api.md "질문"): what participants asked, newest first, split into 답변 대기 and 답변 완료, and
 * 자주 묻는 질문. Picking a question opens it beside the list (below it on a phone) with the answer box and
 * "자주 묻는 질문에도 올리기". "AI로 답변 쓰기" fills an empty answer box from what every participant already
 * reads and shows those sources (DEC-188). Needs PARTICIPANT_READ, the roster's key. New questions reach operators as
 * one 알림 row with a count and a phone push, so the menu has no count of its own.
 */
export function EventQuestions() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <QuestionsBody event={event} spaceName={spaceName} />}</EventScreen>;
}

function QuestionsBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const board = useQuery({
    queryKey: queryKeys.questionBoard(eventId),
    queryFn: ({ signal }) => getQuestionBoard(eventId, signal),
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
  });
  const mayWrite = event.lifecycleStatus !== "ARCHIVED";
  return (
    <OperatorShell title="질문·답변" spaceName={spaceName} eventName={event.name} eventHref={`/events/${eventId}`} framed>
      <div className="event-questions">
        {board.data ? (
          <Questions eventId={eventId} board={board.data} mayWrite={mayWrite} />
        ) : isApiError(board.error) && board.error.status === 403 ? (
          <p className="event-questions__blocked" role="note">
            {sentenceLines("질문을 볼 권한이 없어요. 행사 Owner에게 요청해 주세요.")}
          </p>
        ) : board.isError ? (
          <div className="event-questions__blocked">
            <p>질문을 불러오지 못했어요.</p>
            <RetryButton onClick={() => reloadQuery(board)}>다시 시도</RetryButton>
          </div>
        ) : (
          <p className="event-questions__muted" role="status">
            불러오는 중이에요.
          </p>
        )}
      </div>
    </OperatorShell>
  );
}

function Questions({ eventId, board, mayWrite }: { eventId: string; board: QuestionBoard; mayWrite: boolean }) {
  const waiting = board.questions.filter((question) => question.answer === null);
  const answered = board.questions.filter((question) => question.answer !== null);
  const [view, setView] = useState<View>(waiting.length > 0 || answered.length === 0 ? "waiting" : "answered");
  const [picked, setPicked] = useState<string | null>(null);
  const shown = view === "waiting" ? waiting : answered;
  const current = shown.find((question) => question.questionId === picked) ?? shown[0] ?? null;
  return (
    <>
      <SegmentedControl
        label="질문 보기"
        options={[
          { value: "waiting", label: `답변 대기 ${waiting.length}` },
          { value: "answered", label: `답변 완료 ${answered.length}` },
          { value: "faqs", label: `자주 묻는 질문 ${board.faqs.length}` },
        ]}
        value={view}
        onChange={(next) => {
          setView(next);
          setPicked(null);
        }}
      />
      {view === "faqs" ? (
        <Faqs eventId={eventId} faqs={board.faqs} mayWrite={mayWrite} />
      ) : shown.length === 0 ? (
        <p className="event-questions__muted">{view === "waiting" ? "기다리는 질문이 없어요." : "답한 질문이 없어요."}</p>
      ) : (
        <div className="event-questions__split">
          <ul className="event-questions__list" aria-label={view === "waiting" ? "답변 대기" : "답변 완료"}>
            {shown.map((question) => (
              <li key={question.questionId}>
                <button
                  type="button"
                  className="event-questions__row scene-press scene-press--row"
                  aria-pressed={current?.questionId === question.questionId}
                  onClick={() => setPicked(question.questionId)}
                >
                  <span className="event-questions__text">{question.body}</span>
                  <span className="event-questions__meta">{askedBy(question)}</span>
                </button>
              </li>
            ))}
          </ul>
          {current ? <AnswerPane key={current.questionId} eventId={eventId} question={current} faqs={board.faqs} mayWrite={mayWrite} /> : null}
        </div>
      )}
    </>
  );
}

function askedBy(question: OperatorQuestion): string {
  return [question.name, question.cohort, noticeStamp(question.askedAt)].filter(Boolean).join(" · ");
}

function AnswerPane({ eventId, question, faqs, mayWrite }: { eventId: string; question: OperatorQuestion; faqs: Faq[]; mayWrite: boolean }) {
  const queryClient = useQueryClient();
  const madeFaq = faqs.find((faq) => faq.faqId === question.faqId) ?? null;
  const [answer, setAnswer] = useState(question.answer ?? "");
  const [toFaq, setToFaq] = useState(madeFaq !== null);
  const [faqQuestion, setFaqQuestion] = useState(madeFaq?.question ?? [...question.body].slice(0, FAQ_QUESTION_MAX).join(""));
  const answerLength = [...answer.trim()].length;
  const faqLength = [...faqQuestion.trim()].length;
  const ready = answerLength > 0 && answerLength <= QUESTION_BODY_MAX && (!toFaq || (faqLength > 0 && faqLength <= FAQ_QUESTION_MAX));
  const send = useMutation({
    mutationFn: () => answerQuestion(eventId, question.questionId, answer.trim(), toFaq ? faqQuestion.trim() : null),
    onSuccess: ({ question: saved, faq }) => {
      queryClient.setQueryData<QuestionBoard>(queryKeys.questionBoard(eventId), (old) =>
        old
          ? {
              questions: old.questions.map((item) => (item.questionId === saved.questionId ? saved : item)),
              faqs: faq ? [...old.faqs.filter((item) => item.faqId !== faq.faqId), faq] : old.faqs,
            }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.questionBoard(eventId) });
    },
  });
  const refreshCredits = useRefreshAiCredits(eventId);
  const draft = useMutation({
    mutationFn: () => draftAnswer(eventId, question.questionId),
    onSuccess: (made) => {
      if (made.answer) setAnswer(made.answer);
    },
    onSettled: refreshCredits,
  });
  // Only into an empty box, so a draft never replaces what the operator wrote.
  const mayDraft = mayWrite && question.mayDraft && question.answer === null && answerLength === 0;
  const sources = answerLength > 0 ? (draft.data?.sources ?? []) : [];
  return (
    <form
      className="event-questions__pane"
      aria-label="답하기"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) send.mutate();
      }}
    >
      <p className="event-questions__meta">{askedBy(question)}</p>
      <NoticeText text={question.body} className="notice-text event-questions__body" />
      <label className="event-questions__label" htmlFor="question-answer">
        답변
      </label>
      <textarea
        id="question-answer"
        className="event-questions__textarea"
        rows={5}
        value={answer}
        maxLength={QUESTION_BODY_MAX + 20}
        disabled={!mayWrite || draft.isPending}
        onChange={(change) => setAnswer(change.target.value)}
      />
      {sources.length > 0 ? <Sources sources={sources} /> : null}
      {mayDraft && draft.data?.answer === null ? (
        <p className="event-questions__meta" role="status">
          공지와 일정에 없는 내용이에요.
        </p>
      ) : null}
      {draft.isError ? (
        <p className="event-questions__error" role="alert">
          {isApiError(draft.error, "AI_CREDITS_EXHAUSTED")
            ? AI_CREDITS_EXHAUSTED_TEXT
            : isApiError(draft.error, "AI_DAILY_LIMIT")
              ? "오늘은 더 쓸 수 없어요."
              : "답변을 쓰지 못했어요."}
        </p>
      ) : null}
      <label className="event-create__check">
        <input type="checkbox" checked={toFaq} disabled={!mayWrite} onChange={(change) => setToFaq(change.target.checked)} />
        자주 묻는 질문에도 올리기
      </label>
      {toFaq ? (
        <div className="event-questions__faq-question">
          <label className="event-questions__label" htmlFor="question-faq">
            모두에게 보이는 질문
          </label>
          <input
            id="question-faq"
            className="event-questions__input"
            value={faqQuestion}
            maxLength={FAQ_QUESTION_MAX + 20}
            disabled={!mayWrite}
            onChange={(change) => setFaqQuestion(change.target.value)}
          />
        </div>
      ) : null}
      {send.isError ? (
        <p className="event-questions__error" role="alert">
          보내지 못했어요. 다시 시도해 주세요.
        </p>
      ) : null}
      {question.answer && question.answeredAt ? (
        <p className="event-questions__meta">
          {[question.answeredByName, noticeStamp(question.answeredAt)].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      {mayWrite ? (
        <div className="event-questions__actions">
          {mayDraft && draft.data?.answer !== null ? (
            <AiButton type="button" variant="secondary" size={40} className="event-questions__draft" loading={draft.isPending} onClick={() => draft.mutate()}>
              AI로 답변 쓰기
            </AiButton>
          ) : null}
          <Button type="submit" loading={send.isPending} disabled={!ready}>
            {question.answer ? "답변 수정" : "답변 등록"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

const SOURCE_KIND = { EVENT: "행사", NOTICE: "공지", SCHEDULE: "일정표", FAQ: "자주 묻는 질문" } as const;

/** What the draft was written from. Pressing one opens its text here, so the answer box stays. */
function Sources({ sources }: { sources: DraftSource[] }) {
  return (
    <ul className="event-questions__sources" aria-label="근거">
      {sources.map((source) => (
        <li key={`${source.type}-${source.title}`}>
          {source.text ? (
            <details>
              <summary>
                <SourceTitle source={source} />
              </summary>
              <NoticeText text={source.text} className="notice-text event-questions__source-text" />
            </details>
          ) : (
            <p>
              <SourceTitle source={source} />
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function SourceTitle({ source }: { source: DraftSource }) {
  return (
    <>
      <span className="event-questions__source-kind">{SOURCE_KIND[source.type]}</span>
      {source.title}
    </>
  );
}

function Faqs({ eventId, faqs, mayWrite }: { eventId: string; faqs: Faq[]; mayWrite: boolean }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="event-questions__faqs">
      {mayWrite ? (
        adding ? (
          <FaqForm eventId={eventId} faq={null} onDone={() => setAdding(false)} />
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setAdding(true)}>
              자주 묻는 질문 추가
            </Button>
          </div>
        )
      ) : null}
      {faqs.length === 0 && !adding ? <p className="event-questions__muted">자주 묻는 질문이 없어요.</p> : null}
      <ul className="event-questions__faq-list">
        {faqs.map((faq) => (
          <li key={faq.faqId}>
            <FaqItem eventId={eventId} faq={faq} mayWrite={mayWrite} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function FaqItem({ eventId, faq, mayWrite }: { eventId: string; faq: Faq; mayWrite: boolean }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <FaqForm eventId={eventId} faq={faq} onDone={() => setEditing(false)} />;
  return (
    <div className="event-questions__faq">
      <p className="event-questions__text">{faq.question}</p>
      <NoticeText text={faq.answer} className="notice-text event-questions__body" />
      {mayWrite ? (
        <div>
          <Button variant="tertiary" size={32} onClick={() => setEditing(true)}>
            수정하기
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function FaqForm({ eventId, faq, onDone }: { eventId: string; faq: Faq | null; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [question, setQuestion] = useState(faq?.question ?? "");
  const [answer, setAnswer] = useState(faq?.answer ?? "");
  const id = faq?.faqId ?? "new";
  const q = [...question.trim()].length;
  const a = [...answer.trim()].length;
  const ready = q > 0 && q <= FAQ_QUESTION_MAX && a > 0 && a <= QUESTION_BODY_MAX;
  // Changes the list at once, then reads it again so a read already on its way cannot put back the old one.
  const update = (change: (old: QuestionBoard) => QuestionBoard) => {
    queryClient.setQueryData<QuestionBoard>(queryKeys.questionBoard(eventId), (old) => (old ? change(old) : old));
    void queryClient.invalidateQueries({ queryKey: queryKeys.questionBoard(eventId) });
  };
  const save = useMutation({
    mutationFn: () => (faq ? saveFaq(eventId, faq.faqId, question.trim(), answer.trim()) : addFaq(eventId, question.trim(), answer.trim())),
    onSuccess: (saved) => {
      update((old) => ({ ...old, faqs: faq ? old.faqs.map((item) => (item.faqId === saved.faqId ? saved : item)) : [...old.faqs, saved] }));
      onDone();
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteFaq(eventId, faq!.faqId),
    onSuccess: () => {
      update((old) => ({
        questions: old.questions.map((item) => (item.faqId === faq!.faqId ? { ...item, faqId: null } : item)),
        faqs: old.faqs.filter((item) => item.faqId !== faq!.faqId),
      }));
      onDone();
    },
  });
  return (
    <form
      className="event-questions__faq event-questions__faq--editing"
      aria-label={faq ? "자주 묻는 질문 수정하기" : "자주 묻는 질문 추가"}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) save.mutate();
      }}
    >
      <label className="event-questions__label" htmlFor={`faq-question-${id}`}>
        질문
      </label>
      <input
        id={`faq-question-${id}`}
        className="event-questions__input"
        value={question}
        maxLength={FAQ_QUESTION_MAX + 20}
        onChange={(change) => setQuestion(change.target.value)}
      />
      <label className="event-questions__label" htmlFor={`faq-answer-${id}`}>
        답변
      </label>
      <textarea
        id={`faq-answer-${id}`}
        className="event-questions__textarea"
        rows={3}
        value={answer}
        maxLength={QUESTION_BODY_MAX + 20}
        onChange={(change) => setAnswer(change.target.value)}
      />
      {save.isError || remove.isError ? (
        <p className="event-questions__error" role="alert">
          저장하지 못했어요. 다시 시도해 주세요.
        </p>
      ) : null}
      <div className="event-questions__actions">
        {faq ? (
          <Button variant="danger-text" loading={remove.isPending} onClick={() => remove.mutate()}>
            내리기
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onDone}>
          취소
        </Button>
        <Button type="submit" loading={save.isPending} disabled={!ready}>
          저장
        </Button>
      </div>
    </form>
  );
}
