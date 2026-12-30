import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../App";
import type { PublishedSchedule, PublishedScheduleItem } from "../api/schedule";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { listOperatorNotices } from "../mocks/noticeStore";
import { setLifecycle } from "../mocks/operatorStore";
import { editAsOtherOperator, publishAsOtherOperator, seedScheduleItem, setSchedulePeriod } from "../mocks/scheduleStore";
import { scheduleNoticeDraft } from "./scheduleNoticeDraft";

const DAYS = [
  { day: 1, date: "2027-01-22", dayLabel: "1월 22일 (금)" },
  { day: 2, date: "2027-01-23", dayLabel: "1월 23일 (토)" },
];

function item(itemId: string, patch: Partial<PublishedScheduleItem> = {}): PublishedScheduleItem {
  return { itemId, day: 2, startTime: "09:30", endTime: "11:00", endsNextDay: false, title: "오전 집회", place: "소강당", audience: "ALL", category: "WORSHIP", description: null, koreaTime: false, ...patch };
}

function snapshot(items: PublishedScheduleItem[]): PublishedSchedule {
  return { status: "PUBLISHED", publishedAt: "2027-01-22T12:00:00Z", days: DAYS, items };
}

describe("schedule notice draft (C7)", () => {
  it("lists changed, added and cancelled items in time order with the old and new values", () => {
    const draft = scheduleNoticeDraft(
      snapshot([item("a"), item("b", { day: 2, startTime: "16:00", endTime: null, title: "산책", place: null })]),
      snapshot([
        item("a", { startTime: "10:00", endTime: "11:30", place: "대강당" }),
        item("c", { startTime: "14:00", endTime: null, title: "레크리에이션", place: "대강당" }),
      ]),
    );
    expect(draft).toEqual({
      title: "일정 변경 안내",
      body: [
        "일정이 바뀌었어요.",
        "",
        "· [변경] 1월 23일 (토) 오전 집회: 시각 09:30–11:00 → 10:00–11:30, 장소 소강당 → 대강당",
        "· [추가] 1월 23일 (토) 14:00 레크리에이션, 대강당",
        "· [취소] 1월 23일 (토) 16:00 산책",
      ].join("\n"),
    });
  });

  it("writes a moved day and a new title, and leaves out description-only changes", () => {
    const draft = scheduleNoticeDraft(snapshot([item("a", { day: 1 }), item("b", { startTime: "13:00" })]), snapshot([item("a", { title: "아침 집회" }), item("b", { startTime: "13:00" })]));
    expect(draft?.body.split("\n").slice(2)).toEqual(["· [변경] 아침 집회: 날짜 1월 22일 (금) → 1월 23일 (토), 제목 오전 집회 → 아침 집회"]);
  });

  it("leaves out 운영진 and 조장 items, and counts a move into or out of 전체 as added or cancelled", () => {
    const before = snapshot([
      item("staff", { audience: "STAFF", title: "본당 세팅" }),
      item("leaders", { audience: "LEADERS", title: "조장 모임" }),
      item("opened", { audience: "STAFF", title: "찬양 연습", startTime: "15:00", endTime: null, place: null }),
      item("hidden", { audience: "ALL", title: "자유 시간", startTime: "17:00", endTime: null, place: null }),
    ]);
    const after = snapshot([
      item("staff", { audience: "STAFF", title: "본당 세팅", startTime: "08:00" }),
      item("leaders", { audience: "LEADERS", title: "조장 모임", place: "2층" }),
      item("new-staff", { audience: "STAFF", title: "운영 회의" }),
      item("opened", { audience: "ALL", title: "찬양 연습", startTime: "15:00", endTime: null, place: null }),
      item("hidden", { audience: "STAFF", title: "자유 시간", startTime: "17:00", endTime: null, place: null }),
    ]);
    const body = scheduleNoticeDraft(before, after)?.body ?? "";
    expect(body).not.toMatch(/본당 세팅|조장 모임|운영 회의/);
    expect(body.split("\n").slice(2)).toEqual(["· [추가] 1월 23일 (토) 15:00 찬양 연습", "· [취소] 1월 23일 (토) 17:00 자유 시간"]);
  });

  it("is null when nothing participants see changed", () => {
    expect(scheduleNoticeDraft(snapshot([item("a")]), snapshot([item("a"), item("s", { audience: "STAFF" })]))).toBeNull();
  });

  it("keeps the body within the notice limit and ends with 외 N건", () => {
    const many = Array.from({ length: 120 }, (_, index) =>
      item(`n${index}`, { title: `아주 긴 이름의 새 프로그램 ${index}번 — 장소와 시간을 꼭 확인해 주세요`, place: "본관 2층 세미나실 B" }),
    );
    const body = scheduleNoticeDraft(snapshot([]), snapshot(many))?.body ?? "";
    expect(body.length).toBeLessThanOrEqual(5000);
    expect(body).toMatch(/\n· 외 \d+건$/);
  });
});

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };

async function openAs(userIndex: number, path = `/events/${EVENT}/schedule`) {
  setLifecycle(EVENT, "ACTIVE", 2);
  await login({ userId: localUsers[userIndex].userId });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function notices() {
  return (listOperatorNotices(EVENT, localUsers[0].userId, new URLSearchParams("status=DRAFT,PUBLISHED")) as { items: { title: string; status: string }[] }).items;
}

describe("공지도 올리기 (C7)", () => {
  beforeEach(() => setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24"));

  it("opens the notice editor with the change draft after publishing, and publishes nothing by itself", async () => {
    const meeting = seedScheduleItem(EVENT, { day: 2, startTime: "09:30", endTime: "11:00", title: "오전 집회", place: "소강당", category: "WORSHIP" });
    const setup = seedScheduleItem(EVENT, { day: 2, startTime: "08:00", title: "본당 세팅", audience: "STAFF" });
    publishAsOtherOperator(EVENT);
    editAsOtherOperator(EVENT, meeting, { startTime: "10:00", endTime: "11:30", place: "대강당" });
    editAsOtherOperator(EVENT, setup, { startTime: "07:30" });
    await openAs(0, `/events/${EVENT}/schedule?day=2`);

    fireEvent.click(await screen.findByRole("button", { name: "공개" }, WAIT));
    const dialog = await screen.findByRole("dialog", { name: "일정표를 공개할까요?" });
    const choice = within(dialog).getByRole("checkbox", { name: /공지도 올리기/ });
    expect(choice).not.toBeChecked();
    fireEvent.click(choice);
    fireEvent.click(within(dialog).getByRole("button", { name: "공개" }));

    expect(await screen.findByText(/공개했어요\. 변경 2 · 알림 \d+명\. 공지는 아직 올리지 않았어요\./, {}, WAIT)).toBeInTheDocument();
    expect(screen.getByLabelText("제목")).toHaveValue("일정 변경 안내");
    const body = screen.getByLabelText("내용");
    expect(body).toHaveValue("일정이 바뀌었어요.\n\n· [변경] 1월 23일 (토) 오전 집회: 시각 09:30–11:00 → 10:00–11:30, 장소 소강당 → 대강당");
    expect(screen.getByRole("checkbox", { name: "전체" })).toBeChecked();
    expect(notices()).toEqual([]);

    fireEvent.change(body, { target: { value: `${(body as HTMLTextAreaElement).value}\n늦지 않게 와 주세요.` } });
    fireEvent.click(screen.getByRole("button", { name: "발행" }));
    expect(await screen.findByRole("heading", { name: "일정 변경 안내" }, WAIT)).toBeInTheDocument();
    expect(notices()).toMatchObject([{ title: "일정 변경 안내", status: "PUBLISHED" }]);
  });

  it("does not offer it on the first publish", async () => {
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁" });
    await openAs(0);
    fireEvent.click(await screen.findByRole("button", { name: "공개" }, WAIT));
    const dialog = await screen.findByRole("dialog", { name: "일정표를 공개할까요?" });
    expect(within(dialog).queryByRole("checkbox", { name: /공지도 올리기/ })).not.toBeInTheDocument();
  });

  it("stays on the board when only 운영진 items changed", async () => {
    const setup = seedScheduleItem(EVENT, { day: 1, startTime: "08:00", title: "본당 세팅", audience: "STAFF" });
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁" });
    publishAsOtherOperator(EVENT);
    editAsOtherOperator(EVENT, setup, { startTime: "07:30" });
    await openAs(0);
    fireEvent.click(await screen.findByRole("button", { name: "공개" }, WAIT));
    const dialog = await screen.findByRole("dialog", { name: "일정표를 공개할까요?" });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /공지도 올리기/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "공개" }));
    expect(await screen.findByText(/공개했어요\. .*참가자에게 알릴 변경이 없어 공지는 만들지 않았어요\./, {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText("모두 공개했어요")).toBeInTheDocument();
    expect(notices()).toEqual([]);
  });

  it("works from 저장하고 바로 공개 on the phone editor", async () => {
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁", place: "식당", category: "MEAL" });
    publishAsOtherOperator(EVENT);
    await openAs(1);
    // The block opens a popover (#1113); 공지도 올리기 is on the full page behind 자세히 쓰기.
    fireEvent.click(await screen.findByRole("link", { name: "18:00 저녁 수정하기" }, WAIT));
    const popover = await screen.findByRole("dialog", { name: "일정 수정하기" }, WAIT);
    fireEvent.click(within(popover).getByRole("link", { name: "자세히 쓰기" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "일정 수정하기" })).toBeNull());
    const form = await screen.findByRole("form", { name: "일정 수정하기" }, WAIT);
    fireEvent.click(within(form).getByRole("button", { name: "10분 미루기" }));
    fireEvent.click(within(form).getByRole("checkbox", { name: /공지도 올리기/ }));
    fireEvent.click(within(form).getByRole("button", { name: "저장하고 바로 공개" }));
    expect(await screen.findByText(/저장하고 공개했어요\. 변경 1/, {}, WAIT)).toBeInTheDocument();
    expect(screen.getByLabelText("내용")).toHaveValue("일정이 바뀌었어요.\n\n· [변경] 1월 22일 (금) 저녁: 시각 18:00–19:00 → 18:10–19:10");
  });

  it("is not offered to someone who cannot write notices", async () => {
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁" });
    publishAsOtherOperator(EVENT);
    await openAs(2);
    expect(await screen.findByText(/일정 쓰기 권한이 없어/, {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /공지도 올리기/ })).not.toBeInTheDocument();
  });
});
