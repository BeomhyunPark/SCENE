import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { setFeature } from "../api/eventFeatures";
import type { Expense, ExpenseBoard } from "../api/expenses";
import { login } from "../api/session";
import { addExpense, saveExpenseSettings } from "../mocks/expenseStore";
import { saveFeePerson, saveFeeSettings } from "../mocks/feeStore";
import { localUsers } from "../mocks/fixtures/seed";
import { seedCheckIn } from "../mocks/checkInStore";
import { setLifecycle } from "../mocks/operatorStore";
import { checkInCandidates } from "../mocks/participantStore";
import { saveRetrospectiveText } from "../mocks/retrospectiveStore";
import { server } from "../mocks/server";
import { addSurveyResponse, setSurveyStatus, surveyResults } from "../mocks/surveyStore";
import { revokePermissions } from "../mocks/taskStore";
import { RETREAT, seedRetreat } from "../test/summarySeed";
import { moneySides } from "./eventReportMoney";

const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

function open(path = "report") {
  return render(
    <MemoryRouter initialEntries={[`/events/${RETREAT}/${path}`]}>
      <App />
    </MemoryRouter>,
  );
}

/** An ended event with two applicants, one of them here, money, a survey answer and a retrospective. */
async function seedEnded() {
  const retreat = seedRetreat();
  retreat.apply({ NAME: "가하나", COHORT: "94", GENDER: { optionId: "opt_female" }, ATTENDANCE: { optionId: "opt_full" } });
  retreat.apply({ NAME: "나두리", COHORT: "95", GENDER: { optionId: "opt_male" }, ATTENDANCE: { optionId: "opt_full" } });
  const people = checkInCandidates(RETREAT);
  seedCheckIn(RETREAT, people[0].participantId);
  saveFeeSettings(RETREAT, { amount: 50_000, guide: null, dueDate: null });
  saveFeePerson(RETREAT, people[0].participantId, "Owner", { paid: true });
  saveExpenseSettings(RETREAT, { budget: 200_000, incomes: [{ label: "교회 지원금", amount: 100_000 }] });
  addExpense(RETREAT, "c1", { amount: 120_000, category: "식비", store: "비밀 가게", payer: "먼저낸이" }, null);
  setLifecycle(RETREAT, "ENDED", 2);
  setSurveyStatus(RETREAT, OWNER, "open");
  const results = surveyResults(RETREAT, OWNER);
  if (!("questions" in results)) throw new Error("no survey");
  const [score, liked, , again] = results.questions;
  people.forEach((person, index) =>
    addSurveyResponse(RETREAT, person.participantId, [
      { fieldId: score.fieldId, value: { optionId: index === 0 ? "opt_score5" : "opt_score4" } },
      { fieldId: liked.fieldId, value: { text: "가하나가 좋았어요" } },
      { fieldId: again.fieldId, value: { value: true } },
    ]),
  );
  saveRetrospectiveText(RETREAT, "잘된 점\n- 모두 제시간에 도착했어요.\n\n다음에는\n- 방을 먼저 정해요.");
  await login({ userId: OWNER });
  await setFeature(RETREAT, "fees", true);
  await setFeature(RETREAT, "expenses", true);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("결과 보고서", () => {
  it("opens from the retrospective with the event's numbers and no participant's name, and prints", async () => {
    await seedEnded();
    const print = vi.fn();
    vi.stubGlobal("print", print);
    open("retrospective");
    fireEvent.click(await screen.findByRole("link", { name: "결과 보고서" }, WAIT));

    const paper = await screen.findByRole("article", { name: "결과 보고서" }, WAIT);
    expect(within(paper).getByRole("heading", { level: 2 })).toHaveTextContent("겨울 수련회 결과 보고서");
    expect(within(paper).getByRole("row", { name: "일시 2027년 1월 22일 – 24일" })).toBeInTheDocument();
    expect(within(paper).getByRole("row", { name: "신청 2명 (여성 1명 · 남성 1명)" })).toBeInTheDocument();
    expect(within(paper).getByRole("row", { name: "참석 1명" })).toBeInTheDocument();
    expect(within(paper).getByRole("row", { name: "회비 (1명) 50,000원 식비 120,000원" })).toBeInTheDocument();
    expect(within(paper).getByRole("row", { name: "합계 150,000원 합계 120,000원" })).toBeInTheDocument();
    expect(within(paper).getByRole("row", { name: "잔액 30,000원 예산 200,000원" })).toBeInTheDocument();
    expect(within(paper).getByRole("row", { name: "전체 만족도 5점 만점에 평균 4.5점" })).toBeInTheDocument();
    expect(within(paper).getByRole("row", { name: /예 100% · 아니요 0%/ })).toBeInTheDocument();
    expect(within(paper).getByRole("heading", { name: "잘된 점" })).toBeInTheDocument();
    expect(within(paper).getByText("모두 제시간에 도착했어요.")).toBeInTheDocument();
    for (const hidden of ["가하나", "나두리", "비밀 가게", "먼저낸이"]) expect(paper).not.toHaveTextContent(hidden);

    fireEvent.click(screen.getByRole("button", { name: "인쇄·PDF 저장" }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("leaves a part out and numbers the rest again", async () => {
    await seedEnded();
    open();
    const paper = await screen.findByRole("article", { name: "결과 보고서" }, WAIT);
    expect(within(paper).getByRole("heading", { name: "3. 설문" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "수입·지출" }));
    expect(within(paper).queryByRole("region", { name: "수입·지출" })).not.toBeInTheDocument();
    expect(within(paper).getByRole("heading", { name: "2. 설문" })).toBeInTheDocument();
  });

  it("has no money, not even its chip, without FINANCE_READ", async () => {
    await seedEnded();
    revokePermissions(RETREAT, OWNER, ["FINANCE_READ"]);
    open();
    const paper = await screen.findByRole("article", { name: "결과 보고서" }, WAIT);
    expect(screen.queryByText("수입·지출")).not.toBeInTheDocument();
    expect(paper).not.toHaveTextContent(/\d원/);
  });

  it("shows no report while a part could not be read", async () => {
    await seedEnded();
    let down = true;
    server.use(
      http.get("/api/v1/operator/events/:eventId/survey/results", () =>
        down ? HttpResponse.json({ code: "FORBIDDEN", status: 403 }, { status: 403 }) : undefined,
      ),
    );
    open();
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("불러오지 못했어요.");
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByRole("article", { name: "결과 보고서" }, WAIT)).toBeInTheDocument();
  });

  it("waits for the event to end", async () => {
    seedRetreat();
    await login({ userId: OWNER });
    const view = open();
    expect(await screen.findByText("행사를 종료한 뒤에 볼 수 있어요.", {}, WAIT)).toBeInTheDocument();
    view.unmount();
    open("retrospective");
    await screen.findByText("행사를 종료한 뒤에 회고를 쓸 수 있어요.", {}, WAIT);
    await waitFor(() => expect(screen.queryByRole("link", { name: "결과 보고서" })).not.toBeInTheDocument());
  });
});

describe("moneySides", () => {
  const board = {
    settings: { budget: 500, incomes: [{ label: "후원", amount: 100 }], version: 1 },
    items: [{ amount: 70, category: null } as Expense, { amount: null, category: "식비" } as Expense],
    fee: { paidCount: 2, received: 200 },
    categories: [],
    aiAvailable: false,
  } satisfies ExpenseBoard;

  it("keeps the 회비 alone while 지출 is off", () => {
    expect(moneySides(board, { withFee: true, withExpenses: false, cleared: false })).toEqual({
      income: { rows: [["회비 (2명)", 200]], sum: 200 },
      spent: null,
      budget: null,
    });
  });

  it("leaves the income out once 개인정보 삭제 took the 회비 with it", () => {
    const after = { ...board, fee: { paidCount: 0, received: 0 } };
    expect(moneySides(after, { withFee: true, withExpenses: true, cleared: true })).toEqual({
      income: null,
      spent: { rows: [["기타", 70]], sum: 70 },
      budget: 500,
    });
    // An event that took no 회비 lost nothing.
    expect(moneySides(after, { withFee: false, withExpenses: true, cleared: true })?.income?.sum).toBe(100);
  });
});
