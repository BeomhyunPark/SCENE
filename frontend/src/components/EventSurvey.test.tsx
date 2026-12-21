import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import * as surveyApi from "../api/survey";
import { ApiError } from "../api/errors";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { participantNotificationCount } from "../mocks/participantNotificationStore";
import { checkInCandidates } from "../mocks/participantStore";
import { addSurveyResponse, readSurvey } from "../mocks/surveyStore";

const EVENT = localEvent.eventId;

async function openAs(userIndex: number, status: "DRAFT" | "ACTIVE" | "ENDED" | "ARCHIVED", path = `/events/${EVENT}/survey`) {
  setLifecycle(EVENT, status, 4);
  await login({ userId: localUsers[userIndex].userId });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("event survey (DEC-116)", () => {
  it("shows the recommended questions and opens only after the event ends", async () => {
    await openAs(0, "ACTIVE");
    const list = await screen.findByRole("region", { name: /문항/ }, { timeout: 4000 });
    expect(within(list).getByText("전체 만족도")).toBeInTheDocument();
    expect(within(list).getByText("다음에도 참여하고 싶으신가요?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "설문 열기" })).not.toBeInTheDocument();
    expect(screen.getByText("행사를 종료한 뒤에 열 수 있어요.")).toBeInTheDocument();
  });

  it("points the empty 결과 at 설문 열기 only when the owner can open it (#1295)", async () => {
    const view = await openAs(0, "ENDED");
    expect(await screen.findByText(/아직 응답이 없어요\./, {}, { timeout: 4000 })).toHaveTextContent("설문 열기로 받기 시작해 보세요.");
    view.unmount();
    await openAs(0, "ACTIVE");
    expect(await screen.findByText("아직 응답이 없어요.", {}, { timeout: 4000 })).toBeInTheDocument();
  });

  it("opens with one notification per participant and then closes", async () => {
    await openAs(0, "ENDED");
    fireEvent.click(await screen.findByRole("button", { name: "설문 열기" }, { timeout: 4000 }));
    fireEvent.click(await screen.findByRole("button", { name: "열기" }));
    expect(await screen.findByText("받는 중")).toBeInTheDocument();
    for (const person of checkInCandidates(EVENT)) {
      expect(participantNotificationCount(person.participantId, "SURVEY_OPENED")).toBe(1);
    }
    fireEvent.click(screen.getByRole("button", { name: "설문 닫기" }));
    fireEvent.click(await screen.findByRole("button", { name: "닫기" }));
    expect(await screen.findByText("닫힘")).toBeInTheDocument();
  });

  it("shows counts and texts without names, and the retrospective links to them", async () => {
    setLifecycle(EVENT, "ENDED", 4);
    const opened = await import("../mocks/surveyStore").then((store) => store.setSurveyStatus(EVENT, localUsers[0].userId, "open"));
    expect("code" in opened).toBe(false);
    const survey = readSurvey(EVENT, localUsers[0].userId) as { questions: { fieldId: string }[] };
    const [overall, best] = survey.questions.map((question) => question.fieldId);
    addSurveyResponse(EVENT, "person-a", [
      { fieldId: overall, value: { optionId: "opt_score5" } },
      { fieldId: best, value: { text: "저녁 찬양" } },
    ]);
    addSurveyResponse(EVENT, "person-b", [{ fieldId: overall, value: { optionId: "opt_score4" } }]);

    await openAs(0, "ENDED", `/events/${EVENT}/retrospective`);
    expect(await screen.findByText(/응답 2 \//, {}, { timeout: 4000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "결과 보기" }));

    const results = await screen.findByRole("region", { name: /결과/ });
    expect(await within(results).findByText("저녁 찬양")).toBeInTheDocument();
    expect(within(results).getByRole("button", { name: "CSV" })).toBeInTheDocument();
    expect(results.textContent).not.toMatch(/person-|김|010/);
  });

  it("lets a staff member read but not change", async () => {
    await openAs(2, "ENDED");
    expect(await screen.findByText("전체 만족도", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "설문 열기" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /수정/ })).not.toBeInTheDocument();
  });

  it("says the participant window has passed when opening is refused", async () => {
    const open = vi.spyOn(surveyApi, "openSurvey").mockRejectedValueOnce(new ApiError({ status: 409, code: "EVENT_ENDED" }));
    await openAs(0, "ENDED");
    fireEvent.click(await screen.findByRole("button", { name: "설문 열기" }, { timeout: 4000 }));
    fireEvent.click(await screen.findByRole("button", { name: "열기" }));
    expect(await screen.findByText("참가자 접속 기간이 지나 설문을 열 수 없어요.")).toBeInTheDocument();
    expect(screen.queryByText("저장하지 못했어요. 잠시 후 다시 시도해 주세요.")).not.toBeInTheDocument();
    open.mockRestore();
  });

  it("keeps the generic text for other failures when opening", async () => {
    const open = vi.spyOn(surveyApi, "openSurvey").mockRejectedValue(new ApiError({ status: 409, code: "CONFLICT" }));
    await openAs(0, "ENDED");
    fireEvent.click(await screen.findByRole("button", { name: "설문 열기" }, { timeout: 4000 }));
    fireEvent.click(await screen.findByRole("button", { name: "열기" }));
    expect(await screen.findByText("저장하지 못했어요. 잠시 후 다시 시도해 주세요.")).toBeInTheDocument();
    expect(screen.queryByText("참가자 접속 기간이 지나 설문을 열 수 없어요.")).not.toBeInTheDocument();
    open.mockRestore();
  });
});
