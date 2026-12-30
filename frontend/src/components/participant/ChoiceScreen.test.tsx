import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../../App";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent } from "../../mocks/fixtures/seed";
import { setLifecycle } from "../../mocks/operatorStore";
import { homeBody } from "../../mocks/participantHomeTestHandlers";
import { seedKakaoFamily, tableApplications } from "../../mocks/participantStore";
import { pick, readChoices, seedChoices, setChoicesOpen } from "../../mocks/scheduleChoiceStore";
import { publishAsOtherOperator, seedScheduleItem, setSchedulePeriod } from "../../mocks/scheduleStore";
import { server } from "../../mocks/server";

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };

const choice = (title: string, capacity: number, speaker: string | null = null, place: string | null = null) => ({ choiceId: crypto.randomUUID(), title, speaker, place, capacity });

function open(path = "") {
  render(
    <MemoryRouter initialEntries={[`/participate/${EVENT}${path}`]}>
      <App />
    </MemoryRouter>,
  );
}

describe("선택 특강 고르기 (DEC-189)", () => {
  const prayer = choice("기도의 기초", 5, "김은혜", "본당");
  const praise = choice("찬양 인도", 1, "박찬미", "소강당");
  let formId: string;
  let itemId: string;
  let other: string;

  const picked = (title: string) => readChoices(EVENT, itemId, { started: false, published: true }).choices.find((one) => one.title === title)?.picked;

  beforeEach(() => {
    ({ formId } = seedDemoRoster(4));
    other = tableApplications(EVENT)[0].participantId;
    setLifecycle(EVENT, "ACTIVE", 2);
    setSchedulePeriod(EVENT, "2036-02-25", "2036-02-27");
    itemId = seedScheduleItem(EVENT, { day: 1, startTime: "14:00", endTime: "15:30", title: "선택 특강", place: "본관" });
    seedChoices(EVENT, itemId, [prayer, praise], []);
    publishAsOtherOperator(EVENT);
  });

  it("asks on the home, and the picked one takes the item's place on the timetable", async () => {
    seedKakaoFamily(EVENT, formId, ["이하늘"], "010-5400-0001");
    pick(itemId, other, praise.choiceId);
    open();
    fireEvent.click(await screen.findByRole("link", { name: "선택 특강 고르기" }, WAIT));
    expect(await screen.findByRole("radio", { name: /찬양 인도/ }, WAIT)).toBeDisabled();
    expect(screen.getByRole("radio", { name: /찬양 인도/ }).closest("label")).toHaveTextContent("마감");
    const save = screen.getByRole("button", { name: "신청하기" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: /기도의 기초.*5자리 남음/ }));
    fireEvent.click(save);

    const change = await screen.findByRole("link", { name: "선택 특강 바꾸기" }, WAIT);
    const block = change.closest<HTMLElement>(".participant-schedule__block")!;
    expect(block).toHaveTextContent("기도의 기초");
    expect(block).toHaveTextContent("김은혜 · 본당");
    expect(within(block).queryByText("선택 특강")).not.toBeInTheDocument();
    expect(picked("기도의 기초")).toBe(1);

    fireEvent.click(screen.getByRole("link", { name: "홈" }));
    expect(await screen.findByRole("heading", { name: "지금·다음 일정" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "선택 특강 고르기" })).not.toBeInTheDocument();
  });

  it("says that the last seat went, and shows it as full", async () => {
    seedKakaoFamily(EVENT, formId, ["이하늘"], "010-5400-0001");
    open(`/schedule/${itemId}`);
    fireEvent.click(await screen.findByRole("radio", { name: /찬양 인도/ }, WAIT));
    pick(itemId, other, praise.choiceId);
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("방금 자리가 찼어요. 다른 특강을 골라 주세요.");
    await waitFor(() => expect(screen.getByRole("radio", { name: /찬양 인도/ })).toBeDisabled());
    expect(screen.getByRole("radio", { name: /찬양 인도/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "신청하기" })).toBeDisabled();
  });

  it("shows only the own pick once it is closed", async () => {
    const [me] = seedKakaoFamily(EVENT, formId, ["이하늘"], "010-5400-0001");
    pick(itemId, me, prayer.choiceId);
    setChoicesOpen(itemId, false);
    open(`/schedule/${itemId}`);
    expect(await screen.findByText("신청을 마감했어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByRole("radio", { name: /기도의 기초.*신청함/ })).toBeChecked();
    expect(screen.queryByRole("button", { name: "바꾸기" })).not.toBeInTheDocument();
  });

  it("does not ask someone who is not there that day", async () => {
    seedKakaoFamily(EVENT, formId, ["이하늘"], "010-5400-0001");
    server.use(
      http.get("/api/v1/participant/schedule", async () =>
        HttpResponse.json({
          status: "PUBLISHED",
          publishedAt: "2026-12-30T00:00:00Z",
          timeZone: "Asia/Seoul",
          serverTime: "2026-12-30T00:00:00Z",
          days: [{ day: 1, date: "2036-02-25", dayLabel: "2월 25일 (월)" }],
          items: [
            { itemId, day: 1, date: "2036-02-25", startTime: "14:00", endTime: "15:30", endsNextDay: false, startsAt: "2036-02-25T05:00:00Z", endsAt: "2036-02-25T06:30:00Z", title: "선택 특강", place: null, description: null, category: "PROGRAM", slotId: null, sortOrder: 0, leadersOnly: false, change: null, choice: { open: true, asked: false, picked: null } },
          ],
          removedItems: [],
        }),
      ),
    );
    open();
    expect(await screen.findByText("선택 특강", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "선택 특강 고르기" })).not.toBeInTheDocument();
  });

  it("picks for each child, and the timetable has a line for each", async () => {
    const [first, second] = seedKakaoFamily(EVENT, formId, ["이하늘", "이바다"], "010-5400-0001");
    server.use(
      http.get("/api/v1/participant/home", () =>
        HttpResponse.json(
          homeBody({
            participant: { name: "이하늘", applicationStatus: "SUBMITTED" },
            family: [
              { participantId: first, name: "이하늘" },
              { participantId: second, name: "이바다" },
            ],
          }),
        ),
      ),
    );
    open();
    const child = await screen.findByRole("region", { name: "이바다" }, WAIT);
    fireEvent.click(await within(child).findByRole("link", { name: "선택 특강 고르기" }, WAIT));
    for (const [name, title] of [
      ["이하늘", "기도의 기초"],
      ["이바다", "찬양 인도"],
    ]) {
      const list = await screen.findByRole("region", { name }, WAIT);
      fireEvent.click(await within(list).findByRole("radio", { name: new RegExp(title) }, WAIT));
      fireEvent.click(within(list).getByRole("button", { name: "신청하기" }));
      await waitFor(() => expect(within(list).getByRole("radio", { name: new RegExp(`${title}.*신청함`) })).toBeChecked(), WAIT);
    }
    expect([picked("기도의 기초"), picked("찬양 인도")]).toEqual([1, 1]);
    fireEvent.click(screen.getAllByRole("link", { name: "일정" })[0]);
    const block = (await screen.findByRole("link", { name: "선택 특강 바꾸기" }, WAIT)).closest<HTMLElement>(".participant-schedule__block")!;
    expect(block).toHaveTextContent("선택 특강");
    expect(within(block).getByText("이하늘 · 기도의 기초 · 본당")).toBeInTheDocument();
    expect(within(block).getByText("이바다 · 찬양 인도 · 소강당")).toBeInTheDocument();
  });
});
