import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import type { ScheduleItem } from "../api/schedule";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { readScheduleBoard, seedScheduleItem, setSchedulePeriod } from "../mocks/scheduleStore";
import { server } from "../mocks/server";
import { chooseOption } from "../test/select";
import { existingMatch, rowOf, rowProblems } from "./schedulePasteRows";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

const PASTED = ["1일차", "14:00~15:00 개회예배 (본당)", "18:00 저녁 (식당)", "2일차", "9:30~12:00 오전 강의 / 소강당", "22:00~21:00 조별 나눔", "4일차", "9:00 해산"].join("\n");

async function open(path = `/events/${EVENT}/schedule`) {
  setLifecycle(EVENT, "ACTIVE", 2);
  setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
  await login({ userId: OWNER });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function board() {
  return readScheduleBoard(EVENT, OWNER) as { items: { title: string; slotId: string | null }[]; publication: { lastPublishedAt: string | null } };
}

describe("일정표 붙여넣기 (DEC-104)", () => {
  it("turns a pasted timetable into a table, keeps marked and repeated rows out, and adds the rest to the working copy", async () => {
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
    await open();
    fireEvent.click(await screen.findByRole("link", { name: "붙여넣기" }, WAIT));
    fireEvent.change(await screen.findByLabelText("한글·엑셀·카톡에서 복사한 일정표", {}, WAIT), { target: { value: PASTED } });
    fireEvent.click(screen.getByRole("button", { name: "AI 표로 만들기" }));

    const rows = await screen.findByRole("list", { name: "붙여 넣은 일정" }, WAIT);
    const items = within(rows).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(within(items[1]).getByText("이미 있음 · 18:00 저녁")).toBeInTheDocument();
    expect(within(items[1]).getByRole("checkbox")).not.toBeChecked();
    expect(within(items[3]).getByText("끝 시각이 시작보다 늦어야 해요")).toBeInTheDocument();
    expect(within(items[3]).getByRole("checkbox")).toBeDisabled();
    expect(within(items[4]).getByText("행사 기간 밖이에요 (원문 4)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "작업본에 추가 2건" })).toBeEnabled();

    // Fixing a marked row puts it in.
    chooseOption(within(items[4]).getByRole("combobox", { name: "5번째 줄 일차" }), "3");
    expect(await screen.findByRole("button", { name: "작업본에 추가 3건" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "작업본에 추가 3건" }));
    expect(await screen.findByText("일정 3건을 작업본에 더했어요. 공개해야 참가자에게 보여요.", {}, WAIT)).toBeInTheDocument();
    const after = board();
    expect(after.items.map((item) => item.title).sort()).toEqual(["개회예배", "오전 강의", "저녁", "해산"]);
    expect(after.publication.lastPublishedAt).toBeNull();
  });

  it("keeps the pasted text and says one line when the model fails", async () => {
    await open(`/events/${EVENT}/schedule/paste`);
    const text = await screen.findByLabelText("한글·엑셀·카톡에서 복사한 일정표", {}, WAIT);
    fireEvent.change(text, { target: { value: "실패할 일정표" } });
    fireEvent.click(screen.getByRole("button", { name: "AI 표로 만들기" }));
    expect(await screen.findByText("표로 만들지 못했어요. 붙여 넣은 글은 그대로예요.", {}, WAIT)).toBeInTheDocument();
    expect(text).toHaveValue("실패할 일정표");
  });

  it("shows no button without a key on the server", async () => {
    server.use(http.get("/api/v1/operator/schedule-paste", () => HttpResponse.json({ available: false })));
    await open();
    expect(await screen.findByRole("link", { name: "일정 추가" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "붙여넣기" })).not.toBeInTheDocument();
  });
});

describe("붙여넣기 줄 검사", () => {
  const days = [
    { day: 1, date: "2027-01-22", dayLabel: "1월 22일 (금)" },
    { day: 2, date: "2027-01-23", dayLabel: "1월 23일 (토)" },
  ];
  const base = rowOf(
    { day: 1, startTime: "12:30", endTime: null, title: "점심", place: null, category: "MEAL", problems: [], original: { day: "1", startTime: "12:30", endTime: "" } },
    "k",
  );
  const item = (patch: Partial<ScheduleItem>) => ({ itemId: "i", day: 1, startTime: "12:00", title: "점심", category: "MEAL", outOfPeriod: false, ...patch }) as ScheduleItem;

  it("checks again after edits with the server's rules", () => {
    expect(rowProblems(base, days)).toEqual([]);
    expect(rowProblems({ ...base, endTime: "12:30" }, days)).toEqual(["끝 시각이 시작보다 늦어야 해요"]);
    expect(rowProblems({ ...base, startTime: "" }, days)).toEqual(["시작 시각을 넣어 주세요 (원문 12:30)"]);
    expect(rowProblems({ ...base, day: 3 }, days)).toEqual(["일차를 알 수 없어요 (원문 1)"]);
    expect(rowProblems({ ...base, title: " " }, days)).toEqual(["제목을 넣어 주세요"]);
    expect(rowProblems({ ...base, endUnknown: true, original: { ...base.original, endTime: "끝까지" } }, days)).toEqual(["끝 시각을 확인해 주세요 (원문 끝까지)"]);
  });

  it("finds the 식사·집회 item already on the board within an hour, or the same start and title", () => {
    expect(existingMatch(base, [item({})])?.itemId).toBe("i");
    expect(existingMatch(base, [item({ startTime: "13:31" })])).toBeNull();
    expect(existingMatch(base, [item({ day: 2 })])).toBeNull();
    expect(existingMatch({ ...base, category: "PROGRAM", title: "특강", startTime: "10:00" }, [item({ category: "PROGRAM", title: "특강", startTime: "10:00" })])).not.toBeNull();
    expect(existingMatch({ ...base, category: "PROGRAM", title: "특강", startTime: "10:00" }, [item({ category: "PROGRAM", title: "찬양", startTime: "10:00" })])).toBeNull();
  });
});
