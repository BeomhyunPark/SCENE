import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { checkedInCount, seedCheckIn, seededParticipants } from "../mocks/checkInStore";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { eventById, operatorRequests, setLifecycle, setStartDate } from "../mocks/operatorStore";
import { server } from "../mocks/server";
import { localDate } from "./participant/scheduleNow";
import { monthDay } from "./taskMonth";

/** DEC-111 (#920): 신청 열기와 행사 운영 시작을 나눈 뒤의 행사 설정·홈·종료·다시 열기·날짜 미루기. */
const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };
const DAY_MS = 24 * 60 * 60 * 1000;

function day(offset: number): string {
  return localDate(Date.now() + offset * DAY_MS);
}

async function open(path: string) {
  await login({ userId: localUsers[0].userId });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function notOwner() {
  server.use(
    // The server gives START_EVENT to the event Owner alone (EVENT_LIFECYCLE, DEC-122 §5).
    http.get("/api/v1/operator/events/:eventId/next-steps", () =>
      HttpResponse.json({ eventStatus: "DRAFT", askAvailable: true, steps: [] }),
    ),
    http.get("/api/v1/operator/events/:eventId/operators", () =>
      HttpResponse.json({
        items: [{ userId: localUsers[0].userId, displayName: "Local manager", role: "MANAGER" }],
        page: { number: 0, size: 50, totalItems: 1, totalPages: 1 },
      }),
    ),
  );
}

describe("행사 설정 in 준비 중 (DEC-111 §3·§4)", () => {
  it("starts the event on its first day after one confirm", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, day(0), day(2));
    await open(`/events/${EVENT}/settings`);
    fireEvent.click(await screen.findByRole("button", { name: "행사 운영 시작" }, WAIT));
    const dialog = await screen.findByRole("dialog", { name: "행사 운영을 시작할까요?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "운영 시작" }));
    expect(await screen.findByText("이 행사를 종료하면 종료 화면으로 바뀌어요.", {}, WAIT)).toBeInTheDocument();
    expect(eventById(EVENT)).toMatchObject({ lifecycleStatus: "ACTIVE", lifecycleVersion: 3 });
    const sent = operatorRequests.filter((request) => request.url.endsWith("/activate")).at(-1);
    expect(sent?.body).toEqual({ expectedLifecycleVersion: 2 });
    expect(screen.queryByRole("button", { name: "행사 운영 시작" })).not.toBeInTheDocument();
  });

  it("keeps the start off before the first day and names the day", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, day(3), day(5));
    await open(`/events/${EVENT}/settings`);
    expect(await screen.findByRole("button", { name: "행사 운영 시작" }, WAIT)).toBeDisabled();
    expect(screen.getByText(`${monthDay(day(3))}부터 시작할 수 있어요.`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "행사 종료" })).toBeEnabled();
  });

  it("asks for dates when the event has none", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, null, null);
    await open(`/events/${EVENT}/settings`);
    expect(await screen.findByRole("button", { name: "행사 운영 시작" }, WAIT)).toBeDisabled();
    expect(screen.getByText("행사 날짜를 먼저 정해 주세요.")).toBeInTheDocument();
  });

  it("leaves only 행사 종료 once the last day is over", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, day(-5), day(-3));
    await open(`/events/${EVENT}/settings`);
    expect(await screen.findByText("행사 기간이 지났어요. 행사를 종료해 주세요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "행사 운영 시작" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "행사 종료" })).toBeInTheDocument();
  });

  it("shows the server's date when it refuses a start the screen allowed", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, day(0), day(2));
    server.use(
      http.post("/api/v1/operator/events/:eventId/activate", () =>
        HttpResponse.json(
          {
            type: "urn:scene:problem:test",
            title: "x",
            status: 409,
            code: "INVALID_STATE_TRANSITION",
            currentStatus: "DRAFT",
            command: "ACTIVATE",
            reason: "BEFORE_START_DATE",
            startDate: "2027-01-22",
          },
          { status: 409, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    );
    await open(`/events/${EVENT}/settings`);
    fireEvent.click(await screen.findByRole("button", { name: "행사 운영 시작" }, WAIT));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "운영 시작" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("1월 22일부터 시작할 수 있어요.");
  });

  it("tells an operator who is not the Owner who starts and ends it", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, day(0), day(2));
    notOwner();
    await open(`/events/${EVENT}/settings`);
    expect(await screen.findByText("행사 Owner만 운영을 시작·종료할 수 있어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "행사 운영 시작" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "행사 종료" })).not.toBeInTheDocument();
  });

  it("ends a 준비 중 event", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, day(3), day(5));
    await open(`/events/${EVENT}/settings`);
    fireEvent.click(await screen.findByRole("button", { name: "행사 종료" }, WAIT));
    expect(await screen.findByRole("heading", { name: "행사를 종료할까요?" }, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "그대로 두기" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "행사 종료" }));
    // The mock event has open tasks: the same warning as an ACTIVE end.
    fireEvent.click(await screen.findByRole("button", { name: "그래도 종료" }, WAIT));
    expect(await screen.findByRole("heading", { name: "행사가 종료됐어요" }, WAIT)).toBeInTheDocument();
    expect(eventById(EVENT)?.lifecycleStatus).toBe("ENDED");
  });
});

describe("행사 홈 첫날 안내 (DEC-111 §8)", () => {
  it("puts 행사 운영 시작 on top for the Owner on the first day", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, day(0), day(2));
    await open(`/events/${EVENT}`);
    // The first line of 다음 할 일 (#1077), from the server's START_EVENT.
    const card = await screen.findByRole("region", { name: "다음 할 일" }, WAIT);
    const line = within(card).getAllByRole("listitem")[0];
    expect(line).toHaveTextContent("오늘 행사 첫날이에요");
    fireEvent.click(within(line).getByRole("button", { name: "행사 운영 시작" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "운영 시작" }));
    // 진행 중: the line goes and 현장 운영 joins the summary strip.
    await waitFor(() => expect(screen.queryByText("오늘 행사 첫날이에요")).not.toBeInTheDocument(), WAIT);
    const stats = screen.getByRole("region", { name: "운영 요약" });
    expect(await within(stats).findByRole("link", { name: /^현장 운영/ }, WAIT)).toBeInTheDocument();
  });

  it("names a later event day differently", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, day(-1), day(1));
    await open(`/events/${EVENT}`);
    const card = await screen.findByRole("region", { name: "다음 할 일" }, WAIT);
    expect(within(card).getAllByRole("listitem")[0]).toHaveTextContent("행사 기간이에요");
  });

  it("gives other operators one line", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, day(0), day(2));
    notOwner();
    await open(`/events/${EVENT}`);
    expect(await screen.findByText("행사 Owner가 운영을 시작하면 체크인할 수 있어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "행사 운영 시작" })).not.toBeInTheDocument();
  });

  it("shows nothing before the first day", async () => {
    setLifecycle(EVENT, "DRAFT", 2);
    setStartDate(EVENT, day(3), day(5));
    await open(`/events/${EVENT}`);
    await screen.findByRole("region", { name: "운영 요약" }, WAIT);
    expect(screen.queryByRole("button", { name: "행사 운영 시작" })).not.toBeInTheDocument();
    expect(screen.queryByText(/운영을 시작하면/)).not.toBeInTheDocument();
  });
});

describe("다시 열기가 준비 중으로 돌아갈 때 (DEC-111 §5)", () => {
  it("lands on a 준비 중 home", async () => {
    setLifecycle(EVENT, "ENDED", 4);
    setStartDate(EVENT, day(3), day(5));
    await login({ userId: localUsers[0].userId });
    render(
      <MemoryRouter initialEntries={[{ pathname: `/events/${EVENT}/reopen`, state: { from: "settings" } }]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/행사 첫날 전이면 준비 중으로 돌아가요/, {}, WAIT)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "다시 여는 이유" }), { target: { value: "잘못 눌렀어요" } });
    fireEvent.click(screen.getByRole("button", { name: "행사 다시 열기" }));
    expect(await screen.findByText("준비 중", {}, WAIT)).toBeInTheDocument();
    expect(eventById(EVENT)?.lifecycleStatus).toBe("DRAFT");
  });
});

describe("진행 중 행사의 시작일 미루기 (DEC-111 §7)", () => {
  it("confirms the check-in reset and says the event went back to 준비 중", async () => {
    setLifecycle(EVENT, "ACTIVE", 2);
    setStartDate(EVENT, day(0), day(2));
    seedCheckIn(EVENT, seededParticipants()[0].participantId);
    await open(`/events/${EVENT}/settings`);
    await screen.findByLabelText("장소", {}, WAIT);
    fireEvent.change(document.getElementById("event-info-start-picker")!, { target: { value: day(10) } });
    fireEvent.change(document.getElementById("event-info-end-picker")!, { target: { value: day(12) } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));

    const dialog = await screen.findByRole("dialog", { name: "행사 시작일 미루기" }, WAIT);
    expect(dialog).toHaveTextContent("행사 시작일이 미뤄져 준비 중으로 돌아가요. 체크인 1명이 취소돼요.");
    expect(eventById(EVENT)?.startDate).toBe(day(0));
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));

    expect(await screen.findByRole("status")).toHaveTextContent("저장했어요. 행사가 준비 중으로 돌아갔어요.");
    const sent = operatorRequests.filter((request) => request.method === "PATCH").at(-1);
    expect(sent?.body).toEqual({ startDate: day(10), endDate: day(12), confirmCheckInReset: true });
    expect(eventById(EVENT)).toMatchObject({ lifecycleStatus: "DRAFT", startDate: day(10) });
    expect(checkedInCount(EVENT)).toBe(0);
  });

  it("saves without a dialog when nobody checked in", async () => {
    setLifecycle(EVENT, "ACTIVE", 2);
    setStartDate(EVENT, day(0), day(2));
    await open(`/events/${EVENT}/settings`);
    await screen.findByLabelText("장소", {}, WAIT);
    fireEvent.change(document.getElementById("event-info-start-picker")!, { target: { value: day(10) } });
    fireEvent.change(document.getElementById("event-info-end-picker")!, { target: { value: day(12) } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("status", {}, WAIT)).toHaveTextContent("저장했어요. 행사가 준비 중으로 돌아갔어요.");
    await waitFor(() => expect(eventById(EVENT)?.lifecycleStatus).toBe("DRAFT"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
