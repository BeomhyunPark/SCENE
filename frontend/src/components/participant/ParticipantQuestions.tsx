import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Route, Routes, useNavigate, useParams } from "react-router";
import { askQuestion, getMyQuestions, QUESTION_BODY_MAX, type MyQuestion, type MyQuestions } from "../../api/questions";
import { queryKeys } from "../../api/queryKeys";
import { reloadQuery } from "../../api/queryClient";
import { Button } from "../Button";
import { BackLink } from "../BackLink";
import { RetryButton } from "../RetryButton";
import { SegmentedControl } from "../SegmentedControl";
import { noticeStamp } from "../notices/noticeCopy";
import { NoticeText } from "../notices/NoticeText";
import { EmptyNote } from "./HomeCard";
import { useMemberId, withMember } from "./familyContext";
import { useParticipantFeed } from "./participantFeed";
import { participantPath } from "./participantTabs";
import { useSessionGuard } from "./sessionGuard";
import { participantCardQuery } from "./updateTargets";
import "../ParticipantGate.css";
import "./ParticipantQuestions.css";

/**
 * 공지 | 질문 (DEC-157): the switch at the top of the 공지 tab while 질문 is on. 질문 is not a sixth tab: the
 * five bottom tabs stay as they are, and the home screen gets no card for it.
 */
export function NoticesSwitch({ current }: { current: "notices" | "questions" }) {
  const { eventId, features } = useParticipantFeed();
  const navigate = useNavigate();
  if (!features?.questions) return null;
  return (
    <SegmentedControl
      label="공지와 질문"
      className="participant-questions__switch"
      options={[
        { value: "notices", label: "공지" },
        { value: "questions", label: "질문" },
      ]}
      value={current}
      onChange={(value) => {
        if (value !== current) navigate(value === "questions" ? participantPath(eventId, "notices", "questions") : participantPath(eventId, "notices"));
      }}
    />
  );
}

/** `notices/questions/*`: my questions and 자주 묻는 질문, and one question at `questions/{questionId}`. */
export function ParticipantQuestions() {
  return (
    <Routes>
      <Route index element={<QuestionList />} />
      <Route path=":questionId" element={<QuestionDetail />} />
    </Routes>
  );
}

function useMyQuestions() {
  const { eventId } = useParticipantFeed();
  const memberId = useMemberId();
  const query = useQuery({
    queryKey: withMember(queryKeys.participantQuestions(eventId), memberId),
    queryFn: ({ signal }) => getMyQuestions(signal, memberId),
    ...participantCardQuery,
    // A new answer arrives with its notification; opening the list shows it.
    refetchOnMount: "always",
  });
  useSessionGuard(query.error);
  return query;
}

function QuestionList() {
  const { eventId } = useParticipantFeed();
  const questions = useMyQuestions();
  const [asking, setAsking] = useState(false);
  return (
    <section className="participant-tab participant-questions" aria-labelledby="participant-questions-title">
      <h1 id="participant-questions-title" className="participant-tab__title">
        공지
      </h1>
      <NoticesSwitch current="questions" />
      {asking ? (
        <AskForm onDone={() => setAsking(false)} />
      ) : (
        <Button block size={48} onClick={() => setAsking(true)}>
          질문하기
        </Button>
      )}
      {questions.isPending ? <EmptyNote>불러오는 중이에요.</EmptyNote> : null}
      {questions.isError ? (
        <div className="notices__retry">
          <EmptyNote>질문을 불러오지 못했어요.</EmptyNote>
          <RetryButton onClick={() => reloadQuery(questions)}>다시 시도</RetryButton>
        </div>
      ) : null}
      {questions.data && questions.data.mine.length > 0 ? (
        <>
          <h2 className="participant-questions__heading">내 질문</h2>
          <ul className="participant-questions__card">
            {questions.data.mine.map((question) => (
              <li key={question.questionId}>
                <Link className="participant-questions__row scene-press scene-press--row" to={participantPath(eventId, "notices", "questions", question.questionId)}>
                  <QuestionState question={question} />
                  <span className="participant-questions__text">{question.body}</span>
                  <span className="participant-questions__meta">{noticeStamp(question.askedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {questions.data && questions.data.faqs.length > 0 ? (
        <>
          <h2 className="participant-questions__heading">자주 묻는 질문</h2>
          <ul className="participant-questions__card">
            {questions.data.faqs.map((faq) => (
              <li key={faq.faqId}>
                <details className="participant-questions__faq">
                  <summary className="participant-questions__row">
                    <span className="participant-questions__text">{faq.question}</span>
                  </summary>
                  <NoticeText text={faq.answer} className="notice-text participant-questions__answer" />
                </details>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

function QuestionState({ question }: { question: MyQuestion }) {
  return question.answer ? (
    <span className="participant-questions__state participant-questions__state--answered">답이 왔어요</span>
  ) : (
    <span className="participant-questions__state">답 기다리는 중</span>
  );
}

function AskForm({ onDone }: { onDone: () => void }) {
  const { eventId } = useParticipantFeed();
  const memberId = useMemberId();
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const length = [...body.trim()].length;
  const ask = useMutation({
    mutationFn: () => askQuestion(body.trim(), memberId),
    onSuccess: (question) => {
      queryClient.setQueryData<MyQuestions>(withMember(queryKeys.participantQuestions(eventId), memberId), (old) =>
        old ? { ...old, mine: [question, ...old.mine] } : old,
      );
      onDone();
    },
  });
  return (
    <form
      className="participant-questions__ask"
      onSubmit={(event) => {
        event.preventDefault();
        if (length > 0 && length <= QUESTION_BODY_MAX) ask.mutate();
      }}
    >
      <label className="participant-gate__label" htmlFor="participant-question-body">
        질문
      </label>
      <textarea
        id="participant-question-body"
        className="participant-gate__input participant-gate__textarea participant-questions__textarea"
        rows={4}
        maxLength={QUESTION_BODY_MAX + 20}
        value={body}
        autoFocus
        aria-describedby="participant-question-help"
        onChange={(event) => setBody(event.target.value)}
      />
      <p id="participant-question-help" className="participant-gate__help">
        운영진에게만 보여요.
      </p>
      {ask.isError ? (
        <p className="participant-gate__error" role="alert">
          보내지 못했어요. 다시 시도해 주세요.
        </p>
      ) : null}
      <div className="participant-questions__actions">
        <Button variant="secondary" size={48} onClick={onDone}>
          취소
        </Button>
        <Button type="submit" size={48} loading={ask.isPending} disabled={length === 0 || length > QUESTION_BODY_MAX}>
          보내기
        </Button>
      </div>
    </form>
  );
}

function QuestionDetail() {
  const { questionId = "" } = useParams();
  const { eventId } = useParticipantFeed();
  const questions = useMyQuestions();
  const back = <BackLink className="participant-tab__back" label="질문" to={participantPath(eventId, "notices", "questions")} />;
  const question = questions.data?.mine.find((item) => item.questionId === questionId);
  if (questions.isPending) {
    return (
      <section className="participant-tab">
        <EmptyNote>불러오는 중이에요.</EmptyNote>
      </section>
    );
  }
  if (!question) {
    return (
      <section className="participant-tab" aria-labelledby="participant-question-missing">
        <div className="participant-tab__head">
          {back}
          <h1 id="participant-question-missing" className="participant-tab__title">
            질문을 볼 수 없어요
          </h1>
        </div>
      </section>
    );
  }
  return (
    <article className="participant-tab participant-questions" aria-label="내 질문">
      <div className="participant-tab__head">{back}</div>
      <div className="participant-questions__bubble">
        <p className="participant-questions__meta">내 질문 · {noticeStamp(question.askedAt)}</p>
        <NoticeText text={question.body} className="notice-text participant-questions__body" />
      </div>
      {question.answer ? (
        <div className="participant-questions__bubble participant-questions__bubble--answer">
          <p className="participant-questions__meta">운영진 · {noticeStamp(question.answeredAt)}</p>
          <NoticeText text={question.answer} className="notice-text participant-questions__body" />
        </div>
      ) : (
        <p className="participant-questions__waiting">답 기다리는 중</p>
      )}
    </article>
  );
}
