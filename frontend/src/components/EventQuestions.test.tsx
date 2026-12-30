import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../App";
import { setFeature } from "../api/eventFeatures";
import { login } from "../api/session";
import { localUsers } from "../mocks/fixtures/seed";
import { setAnswerDrafts } from "../mocks/handlers/questions";
import { participantNotificationCount } from "../mocks/participantNotificationStore";
import { tableApplications } from "../mocks/participantStore";
import { addQuestion, faqsOf, questionsOf } from "../mocks/questionStore";
import { RETREAT, seedRetreat } from "../test/summarySeed";

const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

function openQuestions() {
  return render(
    <MemoryRouter initialEntries={[`/events/${RETREAT}/questions`]}>
      <App />
    </MemoryRouter>,
  );
}

async function seed() {
  const retreat = seedRetreat(null);
  const applicationId = retreat.apply({ NAME: "하늘", COHORT: "94" });
  const participantId = tableApplications(RETREAT).find((row) => row.applicationId === applicationId)!.participantId;
  await login({ userId: OWNER });
  await setFeature(RETREAT, "questions", true);
  return participantId;
}

describe("질문 (DEC-157) operator", () => {
  it("answers a question, tells the asker once, and puts it on 자주 묻는 질문", async () => {
    const participantId = await seed();
    addQuestion(RETREAT, participantId, "수건이랑 세면도구 따로 챙겨야 하나요?");
    openQuestions();
    const pane = await screen.findByRole("form", { name: "답하기" }, WAIT);
    expect(screen.getByRole("button", { name: "답변 대기 1" })).toHaveAttribute("aria-pressed", "true");
    expect(within(pane).getByText("하늘 · 94", { exact: false })).toBeInTheDocument();

    fireEvent.change(within(pane).getByLabelText("답변"), { target: { value: "수건은 숙소에 있어요." } });
    fireEvent.click(within(pane).getByLabelText("자주 묻는 질문에도 올리기"));
    const faqQuestion = within(pane).getByLabelText("모두에게 보이는 질문");
    expect(faqQuestion).toHaveValue("수건이랑 세면도구 따로 챙겨야 하나요?");
    fireEvent.change(faqQuestion, { target: { value: "수건 챙겨야 하나요?" } });
    fireEvent.click(within(pane).getByRole("button", { name: "답변 등록" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "답변 대기 0" })).toBeInTheDocument(), WAIT);
    expect(questionsOf(RETREAT)[0].answer).toBe("수건은 숙소에 있어요.");
    expect(faqsOf(RETREAT).map((faq) => faq.question)).toEqual(["수건 챙겨야 하나요?"]);
    expect(participantNotificationCount(participantId, "QUESTION_ANSWERED")).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "자주 묻는 질문 1" }));
    expect(await screen.findByText("수건 챙겨야 하나요?", undefined, WAIT)).toBeInTheDocument();
  });

  it("writes, changes and takes off a 자주 묻는 질문 entry", async () => {
    await seed();
    openQuestions();
    fireEvent.click(await screen.findByRole("button", { name: "자주 묻는 질문 0" }, WAIT));
    fireEvent.click(screen.getByRole("button", { name: "자주 묻는 질문 추가" }));
    const form = screen.getByRole("form", { name: "자주 묻는 질문 추가" });
    fireEvent.change(within(form).getByLabelText("질문"), { target: { value: "버스는 몇 시예요?" } });
    fireEvent.change(within(form).getByLabelText("답변"), { target: { value: "8시에 출발해요." } });
    fireEvent.click(within(form).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "자주 묻는 질문 1" })).toBeInTheDocument(), WAIT);
    expect(screen.getByText("8시에 출발해요.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "수정하기" }));
    fireEvent.click(within(screen.getByRole("form", { name: "자주 묻는 질문 수정하기" })).getByRole("button", { name: "내리기" }));
    await waitFor(() => expect(faqsOf(RETREAT)).toHaveLength(0), WAIT);
    expect(await screen.findByText("자주 묻는 질문이 없어요.", undefined, WAIT)).toBeInTheDocument();
  });
});

describe("AI로 답변 쓰기 (DEC-188)", () => {
  afterEach(() => setAnswerDrafts([]));

  const draftButton = (pane: HTMLElement) => within(pane).queryByRole("button", { name: "AI로 답변 쓰기" });

  it("fills the empty box, shows what it rests on, and registers nothing by itself", async () => {
    const participantId = await seed();
    addQuestion(RETREAT, participantId, "수건 챙겨야 하나요?");
    setAnswerDrafts([
      {
        word: "수건",
        draft: {
          answer: "네, 수건은 챙겨 오셔야 해요.",
          sources: [
            { type: "NOTICE", title: "준비물 안내", text: "수건, 세면도구" },
            { type: "SCHEDULE", title: "1일차 18:00 저녁 식사", text: "" },
          ],
        },
      },
    ]);
    openQuestions();
    const pane = await screen.findByRole("form", { name: "답하기" }, WAIT);
    fireEvent.click(draftButton(pane)!);

    await waitFor(() => expect(within(pane).getByLabelText("답변")).toHaveValue("네, 수건은 챙겨 오셔야 해요."), WAIT);
    const sources = within(pane).getByRole("list", { name: "근거" });
    expect(within(sources).getAllByRole("listitem")).toHaveLength(2);
    expect(within(sources).getByText("수건, 세면도구")).toBeInTheDocument();
    expect(questionsOf(RETREAT)[0].answer).toBeNull();
    expect(draftButton(pane)).toBeNull();

    fireEvent.click(within(pane).getByRole("button", { name: "답변 등록" }));
    await waitFor(() => expect(questionsOf(RETREAT)[0].answer).toBe("네, 수건은 챙겨 오셔야 해요."), WAIT);
  });

  it("says when nothing answers it, and leaves what the operator wrote alone", async () => {
    const participantId = await seed();
    addQuestion(RETREAT, participantId, "강아지 데려가도 되나요?");
    openQuestions();
    const pane = await screen.findByRole("form", { name: "답하기" }, WAIT);
    fireEvent.change(within(pane).getByLabelText("답변"), { target: { value: "확인" } });
    expect(draftButton(pane)).toBeNull();
    fireEvent.change(within(pane).getByLabelText("답변"), { target: { value: "" } });
    fireEvent.click(draftButton(pane)!);
    expect(await within(pane).findByText("공지와 일정에 없는 내용이에요.", undefined, WAIT)).toBeInTheDocument();
    expect(within(pane).getByLabelText("답변")).toHaveValue("");
  });

  it("tells a failure and can be pressed again", async () => {
    const participantId = await seed();
    addQuestion(RETREAT, participantId, "실패하는 질문");
    openQuestions();
    const pane = await screen.findByRole("form", { name: "답하기" }, WAIT);
    fireEvent.click(draftButton(pane)!);
    expect(await within(pane).findByText("답변을 쓰지 못했어요.", undefined, WAIT)).toBeInTheDocument();
    expect(draftButton(pane)).toBeEnabled();
  });

  it("is not offered for a question about health", async () => {
    const participantId = await seed();
    addQuestion(RETREAT, participantId, "땅콩 알레르기가 있는데 간식은 어떻게 하나요?");
    openQuestions();
    const pane = await screen.findByRole("form", { name: "답하기" }, WAIT);
    expect(draftButton(pane)).toBeNull();
  });
});
