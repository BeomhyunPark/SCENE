import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { createEvent, getEvent } from "../api/events";
import { NEXT_STEP_ACTIONS } from "../api/nextSteps";
import { login } from "../api/session";
import { localEvent, localSpace, localUsers } from "../mocks/fixtures/seed";
import { MOCK_REASONS } from "../mocks/handlers/nextSteps";
import { problem } from "../mocks/problem";
import { server } from "../mocks/server";
import { NEXT_STEP_COPY, OFF_TEXT } from "./nextStepCopy";

const WAIT = { timeout: 4000 };
const PATH = "/api/v1/operator/events/:eventId/next-steps";

function open(eventId: string) {
  return render(
    <MemoryRouter initialEntries={[`/events/${eventId}`]}>
      <App />
    </MemoryRouter>,
  );
}

function answer(steps: unknown[], askAvailable = true, askAllowed: boolean | undefined = true) {
  server.use(http.get(PATH, () => HttpResponse.json({ eventStatus: "DRAFT", askAvailable, askAllowed, steps })));
}

const card = () => screen.findByRole("region", { name: "지금 할 일" }, WAIT);
const rows = (region: HTMLElement) => within(region).getAllByRole("listitem");

describe("지금 할 일 words (DEC-122)", () => {
  it("has words and a way in for every action the server can send", () => {
    // The server's allowlist is the enum; this screen must know each key (api.md "다음 할 일").
    const java = readFileSync(
      resolve(import.meta.dirname, "../../../backend/src/main/java/app/scene/event/nextstep/NextStepAction.java"),
      "utf8",
    );
    const serverKeys = [...java.matchAll(/^\s{2}([A-Z_]+)\(/gm)].map((match) => match[1]);
    expect(serverKeys.length).toBeGreaterThan(0);
    expect([...NEXT_STEP_ACTIONS].sort()).toEqual([...serverKeys].sort());
    for (const action of NEXT_STEP_ACTIONS) {
      const copy = NEXT_STEP_COPY[action];
      expect(copy.button.length).toBeGreaterThan(0);
      if (action !== "START_EVENT" && action !== "SHARE_ADDRESS") expect(copy.path).toMatch(/^[a-z]/);
      for (const count of [null, 3]) {
        const text = copy.text(count, { today: "2027-01-10", startDate: "2027-01-10", place: null });
        // One short sentence, the number once at most, never half-made around a missing number.
        expect(text).not.toMatch(/[.?!]\s|null|undefined|\s{2}|^\s|\s$/);
        expect(text.split("3").length - 1).toBeLessThanOrEqual(1);
        const off = OFF_TEXT[action]?.(count);
        if (off) expect(off).not.toMatch(/null|undefined|\s{2}/);
      }
    }
  });
});

describe("the 행사 설정 step", () => {
  const say = (startDate: string | null, place: string | null) => NEXT_STEP_COPY.EVENT_INFO.text(null, { today: "2027-01-10", startDate, place });

  it("names only what is missing", () => {
    expect(say(null, null)).toBe("행사 날짜와 장소를 정하세요");
    expect(say("2027-02-25", null)).toBe("행사 장소를 정하세요");
    expect(say(null, "수양관")).toBe("행사 날짜를 정하세요");
  });
});

describe("지금 할 일 on the event home (#1077)", () => {
  it("shows a new event's first steps without a strip of zeros and no separate 기능 더하기 card", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createEvent(localSpace.spaceId, { name: "겨울 수련회", eventType: "RETREAT" });
    open(created.eventId);
    const region = await card();
    const lines = rows(region);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toHaveTextContent("행사 날짜와 장소를 정하세요");
    expect(within(lines[0]).getByRole("button", { name: "행사 설정" })).toBeInTheDocument();
    expect(lines[1]).toHaveTextContent("신청서를 만들어 신청을 받으세요");
    expect(lines[2]).toHaveTextContent("일정표에 일정을 넣으세요");
    expect(within(screen.getByRole("main")).queryByRole("link", { name: "기능 추가" })).not.toBeInTheDocument();
    expect(screen.queryByText(/쓸 기능을 골라 보세요|미완료/)).not.toBeInTheDocument();
    // 숫자가 하나도 없는 새 행사는 요약 칸 없이 지금 할 일이 먼저 온다 (#1279). 다가오는 일정 칸도 없다.
    await waitFor(() => expect(screen.queryByRole("region", { name: "운영 요약" })).not.toBeInTheDocument());

    fireEvent.click(within(lines[0]).getByRole("button", { name: "행사 설정" }));
    expect(await screen.findByRole("heading", { level: 1, name: "행사 설정" }, WAIT)).toBeInTheDocument();
  });

  it("turns the feature on with the one press and opens its screen", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createEvent(localSpace.spaceId, { name: "겨울 수련회", eventType: "RETREAT" });
    answer([{ action: "ASSIGN_ROOMS", count: 21, feature: "rooms" }]);
    open(created.eventId);
    const line = rows(await card())[0];
    expect(line).toHaveTextContent("숙박 신청이 21명 있어요");
    expect(line).not.toHaveTextContent(/기능|켜/);
    fireEvent.click(within(line).getByRole("button", { name: "숙소 배정 시작" }));
    expect(await screen.findByRole("heading", { level: 1, name: "숙소" }, WAIT)).toBeInTheDocument();
    expect((await getEvent(created.eventId)).features).toEqual(["rooms", "tasks"]);
    // The menu follows at once, as from 기능 더하기.
    expect(screen.getAllByRole("link", { name: "숙소" }).length).toBeGreaterThan(0);
  });

  it("opens the end confirmation itself from the 행사 종료 line", async () => {
    await login({ userId: localUsers[0].userId });
    answer([{ action: "END_EVENT", count: null }]);
    open(localEvent.eventId);
    const line = rows(await card())[0];
    expect(line).toHaveTextContent("행사 기간이 끝났어요");
    fireEvent.click(within(line).getByRole("button", { name: "행사 종료" }));
    expect(await screen.findByRole("heading", { name: "행사를 종료할까요?" }, WAIT)).toBeInTheDocument();
  });

  it("stays on the home with one line when the feature cannot be turned on", async () => {
    await login({ userId: localUsers[0].userId });
    answer([{ action: "ASSIGN_GROUPS", count: 4, feature: "groups" }]);
    server.use(http.put("/api/v1/operator/events/:eventId/features/:feature", () => problem(403, "FORBIDDEN")));
    open(localEvent.eventId);
    const line = rows(await card())[0];
    expect(line).toHaveTextContent("신청한 4명을 조로 나눠 보세요");
    fireEvent.click(within(line).getByRole("button", { name: "조 편성 시작" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("행사 Owner만 시작할 수 있어요.");
    expect(screen.getByRole("region", { name: "지금 할 일" })).toBeInTheDocument();
  });

  it("names the button after the screen, with 시작 only where the press turns it on", async () => {
    await login({ userId: localUsers[0].userId });
    answer([
      { action: "ASSIGN_GROUPS", count: 4, feature: "groups" },
      { action: "ASSIGN_ROOMS", count: 2, feature: null },
    ]);
    open(localEvent.eventId);
    const [off, on] = rows(await card());
    expect(within(off).getByRole("button")).toHaveTextContent(/^조 편성 시작$/);
    expect(within(on).getByRole("button")).toHaveTextContent(/^숙소$/);
  });

  it("opens a feature that is already on without turning anything on", async () => {
    await login({ userId: localUsers[0].userId });
    let turnedOn = 0;
    server.use(
      http.put("/api/v1/operator/events/:eventId/features/:feature", () => {
        turnedOn += 1;
        return HttpResponse.json({ features: [] });
      }),
    );
    answer([{ action: "PUBLISH_SCHEDULE", count: 2, feature: null }]);
    open(localEvent.eventId);
    const line = rows(await card())[0];
    expect(line).toHaveTextContent("일정표에 공개하지 않은 변경이 2개 있어요");
    fireEvent.click(within(line).getByRole("button", { name: "일정표" }));
    expect(await screen.findByRole("heading", { level: 1, name: "일정표" }, WAIT)).toBeInTheDocument();
    expect(turnedOn).toBe(0);
  });

  it("starts the event from its START_EVENT line", async () => {
    await login({ userId: localUsers[0].userId });
    answer([{ action: "START_EVENT", count: null, feature: null }]);
    open(localEvent.eventId);
    const line = rows(await card())[0];
    expect(line).toHaveTextContent("행사 기간이에요");
    fireEvent.click(within(line).getByRole("button", { name: "행사 운영 시작" }));
    expect(await screen.findByRole("dialog", { name: "행사 운영을 시작할까요?" })).toBeInTheDocument();
  });

  it("has no card when there is nothing to do, and leaves out keys it has no words for", async () => {
    await login({ userId: localUsers[0].userId });
    answer([{ action: "SOMETHING_NEW", count: 1, feature: null }]);
    open(localEvent.eventId);
    await screen.findByRole("region", { name: "운영 요약" }, WAIT);
    await waitFor(() => expect(screen.queryByRole("region", { name: "지금 할 일" })).not.toBeInTheDocument());
  });
});

describe("AI에게 물어보기 (DEC-122 §4)", () => {
  it("asks only on the press and shows the AI's order and reasons in the same card", async () => {
    await login({ userId: localUsers[0].userId });
    let asked = 0;
    answer([
      { action: "EVENT_INFO", count: null, feature: null },
      { action: "ADD_SCHEDULE", count: null, feature: null },
    ]);
    server.use(
      http.post(`${PATH}/ask`, () => {
        asked += 1;
        return HttpResponse.json({
          steps: [
            { action: "ADD_SCHEDULE", count: null, feature: null, reason: MOCK_REASONS[0] },
            { action: "EVENT_INFO", count: null, feature: null, reason: MOCK_REASONS[1] },
          ],
        });
      }),
    );
    open(localEvent.eventId);
    const region = await card();
    expect(asked).toBe(0);
    fireEvent.click(within(region).getByRole("button", { name: "AI에게 물어보기" }));
    await waitFor(() => expect(rows(region)[0]).toHaveTextContent("일정표에 일정을 넣으세요"));
    expect(rows(region)[0]).toHaveTextContent(MOCK_REASONS[0]);
    expect(rows(region)[1]).toHaveTextContent("행사 장소를 정하세요");
    expect(rows(region)[1]).toHaveTextContent(MOCK_REASONS[1]);
    expect(asked).toBe(1);
  });

  it("keeps the rules' list when the AI fails", async () => {
    await login({ userId: localUsers[0].userId });
    answer([{ action: "EVENT_INFO", count: null, feature: null }]);
    server.use(http.post(`${PATH}/ask`, () => problem(502, "AI_FAILED")));
    open(localEvent.eventId);
    const region = await card();
    fireEvent.click(within(region).getByRole("button", { name: "AI에게 물어보기" }));
    expect(await within(region).findByRole("alert")).toHaveTextContent("AI 답을 받지 못했어요.");
    expect(rows(region)).toHaveLength(1);
    expect(rows(region)[0]).toHaveTextContent("행사 장소를 정하세요");
  });

  it("says the credits are used up", async () => {
    await login({ userId: localUsers[0].userId });
    answer([{ action: "EVENT_INFO", count: null, feature: null }]);
    server.use(http.post(`${PATH}/ask`, () => problem(429, "AI_CREDITS_EXHAUSTED")));
    open(localEvent.eventId);
    const region = await card();
    fireEvent.click(within(region).getByRole("button", { name: "AI에게 물어보기" }));
    expect(await within(region).findByRole("alert")).toHaveTextContent("이번 달 AI 크레딧을 다 썼어요.");
  });

  it("has no AI button without a key on the server", async () => {
    await login({ userId: localUsers[0].userId });
    answer([{ action: "EVENT_INFO", count: null, feature: null }], false);
    open(localEvent.eventId);
    const region = await card();
    expect(within(region).queryByRole("button", { name: "AI에게 물어보기" })).not.toBeInTheDocument();
  });

  it("shows other operators the button disabled, with who may ask (사용자 결정 2026-12-11)", async () => {
    await login({ userId: localUsers[1].userId });
    let asked = 0;
    answer([{ action: "PUBLISH_SCHEDULE", count: 2, feature: null }], true, false);
    server.use(
      http.post(`${PATH}/ask`, () => {
        asked += 1;
        return problem(403, "FORBIDDEN");
      }),
    );
    open(localEvent.eventId);
    const region = await card();
    const button = within(region).getByRole("button", { name: "AI에게 물어보기" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("행사 Owner만 물어볼 수 있어요.");
    fireEvent.click(button);
    expect(asked).toBe(0);
    expect(within(region).queryByText(/AI 크레딧/)).not.toBeInTheDocument();
  });

  it("follows the server, not the operator list: an Owner sent askAllowed false cannot ask", async () => {
    await login({ userId: localUsers[0].userId });
    answer([{ action: "EVENT_INFO", count: null, feature: null }], true, false);
    open(localEvent.eventId);
    expect(within(await card()).getByRole("button", { name: "AI에게 물어보기" })).toBeDisabled();
  });
});
