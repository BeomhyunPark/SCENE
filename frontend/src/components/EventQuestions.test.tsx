import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { setFeature } from "../api/eventFeatures";
import { login } from "../api/session";
import { localUsers } from "../mocks/fixtures/seed";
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

    fireEvent.click(screen.getByRole("button", { name: "고치기" }));
    fireEvent.click(within(screen.getByRole("form", { name: "자주 묻는 질문 고치기" })).getByRole("button", { name: "내리기" }));
    await waitFor(() => expect(faqsOf(RETREAT)).toHaveLength(0), WAIT);
    expect(await screen.findByText("자주 묻는 질문이 없어요.", undefined, WAIT)).toBeInTheDocument();
  });
});
