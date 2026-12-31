import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { groupPeople, moveAsOtherOperator, publish as publishGroups, readBoard, seedGroup } from "../mocks/groupStore";
import { eventById, setLifecycle } from "../mocks/operatorStore";
import { server } from "../mocks/server";
import {
  editAsOtherOperator,
  publishAsOtherOperator,
  readParticipantSchedule,
  readScheduleBoard,
  scheduleBoardVersion,
  seedScheduleItem,
  setSchedulePeriod,
} from "../mocks/scheduleStore";
import { chooseOption, selectValue } from "../test/select";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

async function openAs(userIndex: number, path = `/events/${EVENT}/schedule`, status: "DRAFT" | "ACTIVE" | "ENDED" = "ACTIVE") {
  setLifecycle(EVENT, status, 2);
  await login({ userId: localUsers[userIndex].userId });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function period() {
  setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
}

function participantView(participantId = groupPeople(EVENT)[0].participantId) {
  return readParticipantSchedule(EVENT, participantId) as { status: string; items: { title: string; startTime: string; place: string | null; change: unknown }[]; removedItems: { title: string }[] };
}

function board() {
  return readScheduleBoard(EVENT, OWNER) as { publication: { hasUnpublishedChanges: boolean } };
}

/** A tap on the block opens it in the popover (#1113). */
async function editItem(rowName: RegExp) {
  fireEvent.click(await screen.findByRole("link", { name: rowName }, WAIT));
  const dialog = await screen.findByRole("dialog", { name: "일정 수정하기" }, WAIT);
  return within(dialog).getByRole("form", { name: "일정 수정하기" });
}

/** The full page, through the popover's 자세히 쓰기: 10분 당기기·미루기, 분류, 칸 연결. */
async function editPage(rowName: RegExp) {
  const popover = await editItem(rowName);
  fireEvent.click(within(popover).getByRole("link", { name: "자세히 쓰기" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "일정 수정하기" })).toBeNull());
  return screen.findByRole("form", { name: "일정 수정하기" }, WAIT);
}

describe("operator schedule (C4)", () => {
  it("takes the event period right there when it has none (#1188)", async () => {
    // The seed event has dates (#907), so this case takes them off.
    Object.assign(eventById(EVENT)!, { startDate: null, endDate: null });
    await openAs(0);
    const dates = await screen.findByRole("form", { name: "행사 날짜" }, WAIT);
    expect(screen.queryByRole("button", { name: "공개" })).not.toBeInTheDocument();
    fireEvent.change(document.getElementById(`event-dates-start-${EVENT}-picker`)!, { target: { value: "2027-02-25" } });
    fireEvent.change(document.getElementById(`event-dates-end-${EVENT}-picker`)!, { target: { value: "2027-02-27" } });
    fireEvent.click(within(dates).getByRole("button", { name: "날짜 저장" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "행사 날짜" })).toBeNull(), WAIT);
    expect(eventById(EVENT)).toMatchObject({ startDate: "2027-02-25", endDate: "2027-02-27" });
  });

  it("adds an item on the full page (자세히 쓰기, old links) and publishes it with one button, and the participant sees it", async () => {
    period();
    await openAs(0, `/events/${EVENT}/schedule/new?day=1`);
    const form = await screen.findByRole("form", { name: "일정 추가" }, WAIT);
    fireEvent.change(within(form).getByLabelText("시작"), { target: { value: "19:30" } });
    fireEvent.change(within(form).getByLabelText("끝 (선택)"), { target: { value: "21:30" } });
    fireEvent.change(within(form).getByLabelText("제목"), { target: { value: "저녁 집회" } });
    fireEvent.change(within(form).getByLabelText("장소 (선택)"), { target: { value: "대강당" } });
    chooseOption(within(form).getByLabelText("분류"), "WORSHIP");
    chooseOption(within(form).getByLabelText(/집회 칸 연결/), "opt_d1_worship");
    fireEvent.click(within(form).getByRole("button", { name: "저장하고 바로 공개" }));

    expect(await screen.findByText(/추가하고 공개했어요\. 추가 1 · 알림 \d+명/, {}, WAIT)).toBeInTheDocument();
    expect(await screen.findByText("모두 공개했어요", {}, WAIT)).toBeInTheDocument();
    const row = screen.getByRole("link", { name: "19:30 저녁 집회 수정하기" });
    expect(within(row).getByText("집회 칸")).toBeInTheDocument();
    expect(participantView().items).toMatchObject([{ title: "저녁 집회", startTime: "19:30", place: "대강당", change: null }]);
  });

  it("does not publish when Enter is pressed in a field (only the button publishes)", async () => {
    period();
    await openAs(0);
    fireEvent.click(await screen.findByRole("button", { name: "일정 추가" }, WAIT));
    const form = await screen.findByRole("form", { name: "일정 추가" }, WAIT);
    fireEvent.change(within(form).getByLabelText("시작"), { target: { value: "19:30" } });
    const title = within(form).getByLabelText("제목");
    fireEvent.change(title, { target: { value: "저녁 집회" } });
    fireEvent.keyDown(title, { key: "Enter", code: "Enter" });
    fireEvent.submit(form); // what a browser's implicit submission on Enter dispatches
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText(/추가하고 공개했어요/)).not.toBeInTheDocument();
    expect(participantView().items).toHaveLength(0);
    expect(within(form).getByRole("button", { name: "저장하고 바로 공개" })).toBeEnabled();
  });

  it("moves an item by 10 minutes, saves and publishes, and the participant sees 변경됨 with the old time", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁", place: "식당", category: "MEAL" });
    publishAsOtherOperator(EVENT);
    await openAs(1);
    const form = await editPage(/18:00 저녁 수정하기/);
    fireEvent.click(within(form).getByRole("button", { name: "10분 미루기" }));
    expect(within(form).getByLabelText("시작")).toHaveValue("18:10");
    expect(within(form).getByLabelText("끝 (선택)")).toHaveValue("19:10");
    fireEvent.change(within(form).getByLabelText("장소 (선택)"), { target: { value: "본관 식당" } });
    fireEvent.click(within(form).getByRole("checkbox", { name: /참가자에게 알림 보내기/ }));
    fireEvent.click(within(form).getByRole("button", { name: "저장하고 바로 공개" }));

    expect(await screen.findByText("저장하고 공개했어요. 변경 1 · 알림 보내지 않음", {}, WAIT)).toBeInTheDocument();
    const [item] = participantView().items;
    expect(item).toMatchObject({ startTime: "18:10", place: "본관 식당", change: { kind: "CHANGED", previous: { startTime: "18:00", endTime: "19:00", place: "식당" } } });
  });

  it("pushes back what follows in the same save, except what is unticked (DEC-171)", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "11:00", endTime: "12:00", title: "특강" });
    seedScheduleItem(EVENT, { day: 1, startTime: "12:00", endTime: "13:00", title: "점심", category: "MEAL" });
    seedScheduleItem(EVENT, { day: 1, startTime: "13:00", endTime: "14:00", title: "휴식" });
    seedScheduleItem(EVENT, { day: 1, startTime: "14:00", endTime: "15:00", title: "조별 활동" });
    seedScheduleItem(EVENT, { day: 1, startTime: "22:00", title: "취침" });
    publishAsOtherOperator(EVENT);
    await openAs(0);
    const form = await editItem(/11:00 특강 수정하기/);
    expect(within(form).queryByText(/뒤 일정/)).toBeNull();
    fireEvent.change(within(form).getByLabelText("끝 (선택)"), { target: { value: "12:30" } });
    expect(within(form).getByRole("radio", { name: "그대로" })).toBeChecked();
    fireEvent.click(within(form).getByRole("radio", { name: "휴식 줄이기" }));
    expect(within(form).getByRole("checkbox", { name: /휴식 1시간 → 30분/ })).toBeChecked();
    expect(within(form).queryByRole("checkbox", { name: /조별 활동/ })).toBeNull();
    fireEvent.click(within(form).getByRole("radio", { name: "30분씩 미루기" }));
    fireEvent.click(within(form).getByRole("checkbox", { name: /취침/ }));
    fireEvent.click(within(form).getByRole("button", { name: "저장하고 바로 공개" }));
    expect(await screen.findByText(/저장하고 공개했어요\. 변경 4 · 알림/, {}, WAIT)).toBeInTheDocument();
    expect(participantView().items.map((item) => `${item.startTime} ${item.title}`)).toEqual(["11:00 특강", "12:30 점심", "13:30 휴식", "14:30 조별 활동", "22:00 취침"]);
  });

  it("saves nothing when another operator changed an item that would move along", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "11:00", endTime: "12:00", title: "특강" });
    const lunch = seedScheduleItem(EVENT, { day: 1, startTime: "12:00", endTime: "13:00", title: "점심", category: "MEAL" });
    await openAs(0);
    const form = await editItem(/11:00 특강 수정하기/);
    fireEvent.change(within(form).getByLabelText("끝 (선택)"), { target: { value: "12:30" } });
    fireEvent.click(within(form).getByRole("radio", { name: "30분씩 미루기" }));
    editAsOtherOperator(EVENT, lunch, { startTime: "12:10" });
    fireEvent.click(within(form).getByRole("button", { name: "저장만" }));
    expect(await within(form).findByText(/다른 운영자가 뒤 일정을 고쳤어요/, {}, WAIT)).toBeInTheDocument();
    expect(await within(form).findByText("12:10 → 12:40", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(within(form).getByRole("button", { name: "저장만" }));
    expect(await screen.findByRole("link", { name: "12:40 점심 수정하기" }, WAIT)).toBeInTheDocument();
  });

  it("asks before publishing other unpublished changes, and saves nothing on cancel", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
    publishAsOtherOperator(EVENT);
    seedScheduleItem(EVENT, { day: 1, startTime: "20:00", title: "레크리에이션" });
    await openAs(0);
    expect(await screen.findByText(/공개하지 않은 변경 1건/, {}, WAIT)).toBeInTheDocument();
    let form = await editItem(/18:00 저녁 수정하기/);
    fireEvent.change(within(form).getByLabelText("시작"), { target: { value: "18:30" } });
    fireEvent.click(within(form).getByRole("button", { name: "저장하고 바로 공개" }));
    let dialog = await screen.findByRole("dialog", { name: "아직 공개하지 않은 다른 변경 1건도 함께 공개해요" }, WAIT);
    expect(within(dialog).getByText("1일차 20:00 레크리에이션")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    expect(participantView().items.map((entry) => entry.startTime)).toEqual(["18:00"]);

    form = screen.getByRole("form", { name: "일정 수정하기" });
    fireEvent.click(within(form).getByRole("button", { name: "저장하고 바로 공개" }));
    dialog = await screen.findByRole("dialog", { name: "아직 공개하지 않은 다른 변경 1건도 함께 공개해요" }, WAIT);
    fireEvent.click(within(dialog).getByRole("button", { name: "함께 공개" }));
    expect(await screen.findByText(/저장하고 공개했어요\. 추가 1 · 변경 1/, {}, WAIT)).toBeInTheDocument();
    expect(participantView().items.map((entry) => `${entry.startTime} ${entry.title}`)).toEqual(["18:30 저녁", "20:00 레크리에이션"]);
  });

  it("keeps only the button row in the sticky bar; the notify check and delete scroll with the body (#711)", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
    await openAs(0);
    const form = await editPage(/18:00 저녁 수정하기/);
    const bar = form.querySelector(".event-schedule__actions") as HTMLElement;
    expect(within(bar).getByRole("button", { name: "저장하고 바로 공개" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "저장만" })).toBeInTheDocument();
    expect(within(bar).queryByRole("checkbox")).toBeNull();
    expect(within(bar).queryByRole("button", { name: "이 일정 지우기" })).toBeNull();
    expect(within(form).getByRole("checkbox", { name: /참가자에게 알림 보내기/ })).toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "이 일정 지우기" })).toBeInTheDocument();
  });

  it("shows the current value next to mine after another operator's edit and saves mine on request", async () => {
    period();
    const id = seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", place: "식당", category: "MEAL" });
    await openAs(0);
    const form = await editItem(/18:00 저녁 수정하기/);
    editAsOtherOperator(EVENT, id, { place: "야외" });
    fireEvent.change(within(form).getByLabelText("장소 (선택)"), { target: { value: "본관 식당" } });
    fireEvent.click(within(form).getByRole("button", { name: "저장만" }));
    const panel = await screen.findByRole("region", { name: "다른 운영자의 변경" }, WAIT);
    const row = within(panel).getByRole("row", { name: /장소/ });
    expect(within(row).getByText("야외")).toBeInTheDocument();
    expect(within(row).getByText("본관 식당")).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "내 수정으로 저장" }));
    expect(await screen.findByText(/저장했어요\. 아직 참가자에게 보이지 않아요/, {}, WAIT)).toBeInTheDocument();
    // The popover closes and the board is read again.
    await waitFor(() => expect(screen.getByRole("link", { name: "18:00 저녁 수정하기" })).toHaveTextContent("본관 식당"));
  });

  it("keeps a slot another item has out of reach", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL", slotId: "opt_d1_dinner" });
    seedScheduleItem(EVENT, { day: 1, startTime: "18:30", title: "간식", category: "MEAL" });
    await openAs(0);
    const form = await editPage(/18:30 간식 수정하기/);
    const slot = within(form).getByLabelText(/식사 칸 연결/);
    fireEvent.click(slot);
    const option = screen.getByRole("option", { name: /저녁 · 다른 일정에 연결됨/ });
    expect(option).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(option);
    expect(selectValue(slot)).toBe("");
  });

  it("deletes and publishes, and the participant sees it cancelled", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "15:00", title: "산책" });
    publishAsOtherOperator(EVENT);
    await openAs(0);
    const form = await editItem(/15:00 산책 수정하기/);
    fireEvent.click(within(form).getByRole("button", { name: "이 일정 지우기" }));
    const dialog = await screen.findByRole("dialog", { name: "이 일정을 지울까요?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "지우고 바로 공개" }));
    expect(await screen.findByText(/지우고 공개했어요\. 삭제 1/, {}, WAIT)).toBeInTheDocument();
    expect(participantView()).toMatchObject({ items: [], removedItems: [{ title: "산책" }] });
  });

  it("publishes the whole board after showing what goes out, with the notification switch", async () => {
    period();
    seedScheduleItem(EVENT, { day: 2, startTime: "09:30", title: "오전 집회", category: "WORSHIP" });
    await openAs(0, `/events/${EVENT}/schedule?day=2`);
    fireEvent.click(await screen.findByRole("button", { name: "공개" }, WAIT));
    const dialog = await screen.findByRole("dialog", { name: "일정표를 공개할까요?" });
    expect(within(dialog).getByText("2일차 09:30 오전 집회")).toBeInTheDocument();
    expect(within(dialog).getByRole("checkbox", { name: /참가자에게 알림 보내기/ })).toBeChecked();
    fireEvent.click(within(dialog).getByRole("button", { name: "공개" }));
    expect(await screen.findByText(/공개했어요\. 추가 1/, {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(board().publication.hasUnpublishedChanges).toBe(false));

    fireEvent.click(screen.getByRole("button", { name: "공개" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "공개" }));
    expect(await screen.findByText("이미 공개한 내용과 같아요. 바뀐 것이 없어요.", {}, WAIT)).toBeInTheDocument();
  });

  it("asks again with the newest board when someone changed it before publishing", async () => {
    period();
    const id = seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁" });
    await openAs(0);
    fireEvent.click(await screen.findByRole("button", { name: "공개" }, WAIT));
    editAsOtherOperator(EVENT, id, { title: "저녁 식사" });
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "공개" }));
    expect(await within(dialog).findByText("그사이 일정표가 바뀌었어요. 최신 내용으로 다시 확인해 주세요.", {}, WAIT)).toBeInTheDocument();
    expect(await within(dialog).findByText("1일차 18:00 저녁 식사", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "공개" }));
    expect(await screen.findByText(/^공개했어요/, {}, WAIT)).toBeInTheDocument();
  });

  it("reads the board again when the operator updates.schedule changes", async () => {
    period();
    const id = seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁" });
    server.use(
      http.get("/api/v1/operator/events/:eventId/updates", () =>
        HttpResponse.json({
          notifications: { latestSeq: 0, unreadCount: 0 },
          notices: 0,
          schedule: scheduleBoardVersion(EVENT),
          checkIns: 0,
          pollAfterSeconds: 1,
          serverTime: new Date().toISOString(),
        }),
      ),
    );
    await openAs(0);
    await screen.findByRole("link", { name: "18:00 저녁 수정하기" }, WAIT);
    editAsOtherOperator(EVENT, id, { title: "저녁 식사" });
    expect(await screen.findByRole("link", { name: "18:00 저녁 식사 수정하기" }, { timeout: 6000 })).toBeInTheDocument();
  }, 10000);

  it("lets STAFF read the working copy without writing", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁" });
    await openAs(2);
    expect(await screen.findByText(/일정 쓰기 권한이 없어 일정표만 볼 수 있어요/, {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText("저녁")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /수정하기/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "공개" })).not.toBeInTheDocument();
  });

  it("lets STAFF open a staff-only item read-only and see 담당자·준비물 in its 설명 (C8)", async () => {
    period();
    const [person] = groupPeople(EVENT);
    seedScheduleItem(EVENT, { day: 1, startTime: "13:00", endTime: "14:00", title: "본당 세팅", place: "본당", audience: "STAFF", description: "담당 김하늘 · 준비물 앰프, 멀티탭" });
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁" });
    publishAsOtherOperator(EVENT);
    expect(participantView(person.participantId).items.map((item) => item.title)).toEqual(["저녁"]);

    await openAs(2);
    const row = await screen.findByRole("link", { name: "13:00 본당 세팅 보기" }, WAIT);
    expect(within(row).getByText("운영진만")).toBeInTheDocument();
    fireEvent.click(row);
    // The same popover, read-only, with the 설명.
    const dialog = await screen.findByRole("dialog", { name: "일정 보기" }, WAIT);
    expect(within(dialog).getByDisplayValue("담당 김하늘 · 준비물 앰프, 멀티탭")).toBeDisabled();
    expect(within(dialog).getByLabelText("제목")).toBeDisabled();
    expect(within(dialog).queryByRole("button", { name: "저장하고 바로 공개" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "이 일정 지우기" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "자세히 보기" })).toHaveAttribute("href", expect.stringMatching(/\/schedule\/[^/]+$/));
    fireEvent.click(within(dialog).getByRole("link", { name: "자세히 보기" }));
    expect(await screen.findByRole("heading", { name: "일정 보기" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByDisplayValue("담당 김하늘 · 준비물 앰프, 멀티탭")).toBeDisabled();
  });

  it("is read-only on an ended event", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁" });
    await openAs(0, `/events/${EVENT}/schedule`, "ENDED");
    expect(await screen.findByText(/종료한 행사라 일정을 바꿀 수 없어요/, {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "공개" })).not.toBeInTheDocument();
  });

  it("shows leader-only items only to the published leader", async () => {
    period();
    const [leader, member] = groupPeople(EVENT);
    const group = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, leader.participantId, group, true);
    moveAsOtherOperator(EVENT, member.participantId, group);
    const groups = readBoard(EVENT, OWNER) as { boardVersion: number };
    publishGroups(EVENT, OWNER, { expectedBoardVersion: groups.boardVersion, confirmUnassigned: true });
    seedScheduleItem(EVENT, { day: 1, startTime: "22:00", endTime: "00:30", title: "조장 모임", audience: "LEADERS" });
    seedScheduleItem(EVENT, { day: 1, startTime: "23:00", title: "운영 회의", audience: "STAFF" });
    publishAsOtherOperator(EVENT);
    expect(participantView(leader.participantId).items.map((item) => item.title)).toEqual(["조장 모임"]);
    expect(participantView(member.participantId).items).toEqual([]);

    await openAs(0);
    const row = await screen.findByRole("link", { name: "22:00 조장 모임 수정하기" }, WAIT);
    expect(row).toHaveTextContent("22:00–00:30 (다음 날)");
    expect(row).toHaveTextContent("조장만");
  });
});

describe("ways into the schedule (C4)", () => {
  it("opens the schedule from the event menu and from the event home", async () => {
    period();
    await openAs(0, `/events/${EVENT}`);
    // The summary strip is the home's way into each area (#485).
    const shortcuts = await screen.findByRole("region", { name: "운영 요약" }, WAIT);
    const link = within(shortcuts).getByRole("link", { name: /^일정/ });
    expect(link).toHaveAttribute("href", `/events/${EVENT}/schedule`);
    fireEvent.click(link);
    expect(await screen.findByRole("heading", { name: "일정표" }, WAIT)).toBeInTheDocument();
    const menuLinks = screen.getAllByRole("link", { name: "일정표" });
    expect(menuLinks.some((link) => link.getAttribute("href") === `/events/${EVENT}/schedule`)).toBe(true);
  });
});

describe("timetable (#466)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function seedDay() {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "08:00", endTime: "08:30", title: "아침", category: "MEAL" });
    seedScheduleItem(EVENT, { day: 1, startTime: "09:00", endTime: "10:30", title: "오전 집회", category: "WORSHIP" });
    seedScheduleItem(EVENT, { day: 1, startTime: "12:00", endTime: "13:00", title: "점심", category: "MEAL" });
    seedScheduleItem(EVENT, { day: 2, startTime: "09:00", endTime: "10:00", title: "둘째 날 집회", category: "WORSHIP" });
  }

  it("draws the current-time line on an event day, marks 지금·다음 and quiets finished items", async () => {
    seedDay();
    // 00:40 UTC is 09:40 on day 1 in Seoul, whatever zone the test machine is in.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-22T00:40:00Z"));
    await openAs(0);
    const running = (await screen.findByRole("link", { name: "09:00 오전 집회 수정하기" }, WAIT)).closest("li")!;
    expect(running).toHaveAttribute("aria-current", "time");
    expect(within(running).getByText("지금")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: "12:00 점심 수정하기" }).closest("li")!).getByText("다음")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "08:00 아침 수정하기" }).closest("li")).toHaveClass("event-schedule__block--past");
    expect(screen.getByRole("tab", { name: /1일차/, selected: true })).toBeInTheDocument();
    expect(document.querySelectorAll(".timetable__now")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "오늘" })).toBeInTheDocument();

    // Another day of the event: the timetable without the line.
    fireEvent.click(screen.getByRole("tab", { name: /2일차/ }));
    expect(await screen.findByRole("link", { name: "09:00 둘째 날 집회 수정하기" }, WAIT)).toBeInTheDocument();
    expect(document.querySelector(".timetable__now")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "오늘" }));
    expect(await screen.findByRole("tab", { name: /1일차/, selected: true }, WAIT)).toBeInTheDocument();
  });

  it("opens on today's day", async () => {
    seedDay();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-23T01:00:00Z"));
    await openAs(0);
    expect(await screen.findByRole("link", { name: "09:00 둘째 날 집회 수정하기" }, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /2일차/, selected: true })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "09:00 둘째 날 집회 수정하기" }).closest("li")).toHaveClass("event-schedule__block--past");
  });

  it("has no line, no 지금 and nothing quiet before the event", async () => {
    seedDay();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T01:00:00Z"));
    await openAs(0);
    const row = await screen.findByRole("link", { name: "08:00 아침 수정하기" }, WAIT);
    expect(row.closest("li")).not.toHaveClass("event-schedule__block--past");
    expect(document.querySelector(".timetable__now")).toBeNull();
    expect(screen.queryByText("지금")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "오늘" })).not.toBeInTheDocument();
  });
});

describe("adding from the timetable (#466)", () => {
  it("shows an empty day as a timetable and adds an item where free time is tapped", async () => {
    period();
    seedScheduleItem(EVENT, { day: 2, startTime: "09:00", endTime: "10:00", title: "둘째 날 집회" });
    await openAs(0);
    expect(await screen.findByText("이날은 일정이 없어요.", {}, WAIT)).toBeInTheDocument();
    // Free time opens once the write permission is known.
    await waitFor(() => expect(document.querySelector(".timetable__column--pick")).not.toBeNull(), WAIT);
    const list = screen.getByRole("list", { name: "1월 22일 (금)" });
    const column = list.parentElement!;
    // jsdom has no layout: the top of the column is the top of the day (07:00).
    fireEvent.pointerDown(column, { button: 0, pointerType: "mouse", clientY: 0 });
    fireEvent.pointerUp(column, { button: 0, pointerType: "mouse", clientY: 0 });
    const dialog = await screen.findByRole("dialog", { name: "일정 추가" }, WAIT);
    const form = within(dialog).getByRole("form", { name: "일정 추가" });
    expect(within(form).getByLabelText("시작")).toHaveValue("07:00");
    expect(within(form).getByLabelText("끝 (선택)")).toHaveValue("07:30");
  });

  it("starts the day at its first item on a phone (#1534)", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("max-width"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁" });
    await openAs(0);
    await waitFor(() => expect(document.querySelector(".timetable__column--pick")).not.toBeNull(), WAIT);
    const hours = [...document.querySelectorAll(".timetable__tick")].map((tick) => tick.textContent);
    expect(hours[0]).toBe("18:00");
    expect(hours.at(-1)).toBe("00:00");
  });

  it("does not offer free time to someone who cannot write", async () => {
    period();
    await openAs(2);
    await screen.findByText(/일정 쓰기 권한이 없어 일정표만 볼 수 있어요/, {}, WAIT);
    expect(document.querySelector(".timetable__column--pick")).toBeNull();
    expect(screen.getByRole("list", { name: "1월 22일 (금)" })).toBeInTheDocument();
  });
});


describe("adding and editing in a popover (#1113)", () => {
  /** Esc is heard only once the dialog's effect has run and taken focus; under load findByRole can return before that. */
  async function ready(dialog: HTMLElement) {
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
  }

  async function openAdd() {
    period();
    await openAs(0);
    fireEvent.click(await screen.findByRole("button", { name: "일정 추가" }, WAIT));
    const dialog = await screen.findByRole("dialog", { name: "일정 추가" }, WAIT);
    return { dialog, form: within(dialog).getByRole("form", { name: "일정 추가" }) };
  }

  it("adds on the board without leaving it: saves and publishes, closes, and reads the timetable again", async () => {
    const { dialog, form } = await openAdd();
    expect(screen.getByRole("button", { name: "공개" })).toBeInTheDocument();
    expect(within(form).getByRole("radio", { name: /1일차/ })).toBeChecked();
    expect(within(form).getByLabelText("제목")).toHaveFocus();
    // Only the core fields; the rest is on the full page.
    expect(within(form).queryByLabelText("분류")).toBeNull();
    expect(within(form).queryByLabelText("설명 (선택)")).toBeNull();
    fireEvent.change(within(form).getByLabelText("시작"), { target: { value: "19:30" } });
    fireEvent.change(within(form).getByLabelText("끝 (선택)"), { target: { value: "21:00" } });
    fireEvent.change(within(form).getByLabelText("제목"), { target: { value: "저녁 집회" } });
    fireEvent.change(within(form).getByLabelText("장소 (선택)"), { target: { value: "대강당" } });
    fireEvent.click(within(form).getByRole("radio", { name: "조장" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "저장하고 바로 공개" }));

    expect(await screen.findByText(/추가하고 공개했어요\. 추가 1 · 알림 \d+명/, {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "일정 추가" })).toBeNull();
    expect(await screen.findByRole("link", { name: "19:30 저녁 집회 수정하기" }, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "일정 추가" })).toHaveFocus();
  });

  it("uses the editor's checks: no title, nothing saved", async () => {
    const { dialog, form } = await openAdd();
    fireEvent.change(within(form).getByLabelText("시작"), { target: { value: "19:30" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "저장만" }));
    expect(await within(form).findByText("제목을 넣어 주세요.")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "일정 추가" })).toBeInTheDocument();
    expect(readScheduleBoard(EVENT, OWNER)).toMatchObject({ items: [] });
  });

  it("closes on Esc at once when nothing was typed", async () => {
    const { dialog } = await openAdd();
    await ready(dialog);
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "일정 추가" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "쓰던 내용을 버릴까요?" })).toBeNull();
  });

  it("asks before throwing away what was typed, on Esc and on a press outside", async () => {
    const { form } = await openAdd();
    fireEvent.change(within(form).getByLabelText("제목"), { target: { value: "저녁 집회" } });
    await ready(screen.getByRole("dialog", { name: "일정 추가" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    let ask = await screen.findByRole("dialog", { name: "쓰던 내용을 버릴까요?" });
    fireEvent.click(within(ask).getByRole("button", { name: "계속 쓰기" }));
    expect(screen.queryByRole("dialog", { name: "쓰던 내용을 버릴까요?" })).toBeNull();
    expect(within(form).getByLabelText("제목")).toHaveValue("저녁 집회");

    fireEvent.pointerDown(document.querySelector(".schedule-add__backdrop")!);
    ask = await screen.findByRole("dialog", { name: "쓰던 내용을 버릴까요?" });
    fireEvent.click(within(ask).getByRole("button", { name: "버리기" }));
    expect(screen.queryByRole("dialog", { name: "일정 추가" })).toBeNull();
    expect(readScheduleBoard(EVENT, OWNER)).toMatchObject({ items: [] });
  });

  it("opens the full page for 자세히 쓰기 with what was typed", async () => {
    const { form } = await openAdd();
    fireEvent.change(within(form).getByLabelText("시작"), { target: { value: "19:30" } });
    fireEvent.change(within(form).getByLabelText("제목"), { target: { value: "저녁 집회" } });
    fireEvent.click(within(form).getByRole("radio", { name: "운영진" }));
    fireEvent.click(within(form).getByRole("link", { name: "자세히 쓰기" }));
    const page = await screen.findByRole("form", { name: "일정 추가" }, WAIT);
    expect(screen.queryByRole("dialog", { name: "일정 추가" })).toBeNull();
    expect(within(page).getByLabelText("분류")).toBeInTheDocument();
    expect(within(page).getByLabelText("시작")).toHaveValue("19:30");
    expect(within(page).getByLabelText("제목")).toHaveValue("저녁 집회");
    expect(within(page).getByRole("radio", { name: "운영진" })).toBeChecked();
  });

  it("asks before publishing other unpublished changes, the same as the editor", async () => {
    seedScheduleItem(EVENT, { day: 1, startTime: "20:00", title: "레크리에이션" });
    const { dialog, form } = await openAdd();
    fireEvent.change(within(form).getByLabelText("시작"), { target: { value: "19:30" } });
    fireEvent.change(within(form).getByLabelText("제목"), { target: { value: "저녁 집회" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "저장하고 바로 공개" }));
    const ask = await screen.findByRole("dialog", { name: "아직 공개하지 않은 다른 변경 1건도 함께 공개해요" }, WAIT);
    // Esc closes the question, not the popover under it.
    await ready(ask);
    fireEvent.keyDown(ask, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "아직 공개하지 않은 다른 변경 1건도 함께 공개해요" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "일정 추가" })).toBeInTheDocument();
    expect(participantView().items).toHaveLength(0);
  });
  it("opens an item beside its block with its values, saves the change and closes", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁", place: "식당", category: "MEAL", description: "메뉴 비빔밥" });
    await openAs(0);
    const form = await editItem(/18:00 저녁 수정하기/);
    expect(within(form).getByLabelText("시작")).toHaveValue("18:00");
    expect(within(form).getByLabelText("제목")).toHaveValue("저녁");
    expect(within(form).getByLabelText("설명 (선택)")).toHaveValue("메뉴 비빔밥");
    fireEvent.change(within(form).getByLabelText("장소 (선택)"), { target: { value: "본관 식당" } });
    fireEvent.click(within(form).getByRole("button", { name: "저장만" }));
    expect(await screen.findByText(/저장했어요\. 아직 참가자에게 보이지 않아요/, {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "일정 수정하기" })).toBeNull();
    await waitFor(() => expect(screen.getByRole("link", { name: "18:00 저녁 수정하기" })).toHaveTextContent("본관 식당"));
  });

  it("deletes from the popover after one question", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "15:00", title: "산책" });
    await openAs(0);
    const form = await editItem(/15:00 산책 수정하기/);
    fireEvent.click(within(form).getByRole("button", { name: "이 일정 지우기" }));
    const ask = await screen.findByRole("dialog", { name: "이 일정을 지울까요?" });
    // Esc closes the question only.
    await ready(ask);
    fireEvent.keyDown(ask, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "일정 수정하기" })).toBeInTheDocument();
    fireEvent.click(within(form).getByRole("button", { name: "이 일정 지우기" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "이 일정을 지울까요?" })).getByRole("button", { name: "지우기만" }));
    expect(await screen.findByText(/지웠어요\./, {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "일정 수정하기" })).toBeNull();
    await waitFor(() => expect(screen.queryByRole("link", { name: "15:00 산책 수정하기" })).toBeNull());
  });

  it("carries what was changed to the item's page for 자세히 쓰기, and the page address still opens directly", async () => {
    period();
    const id = seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
    await openAs(0);
    const form = await editItem(/18:00 저녁 수정하기/);
    fireEvent.change(within(form).getByLabelText("제목"), { target: { value: "저녁 식사" } });
    fireEvent.click(within(form).getByRole("link", { name: "자세히 쓰기" }));
    const page = await screen.findByRole("form", { name: "일정 수정하기" }, WAIT);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(within(page).getByLabelText("제목")).toHaveValue("저녁 식사");
    expect(within(page).getByLabelText("분류")).toBeInTheDocument();
    cleanup();

    await openAs(0, `/events/${EVENT}/schedule/${id}`);
    const direct = await screen.findByRole("form", { name: "일정 수정하기" }, WAIT);
    expect(within(direct).getByLabelText("제목")).toHaveValue("저녁");
  });

  it("does not open the popover when the press moved (a drag on the block)", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁" });
    await openAs(0);
    const row = await screen.findByRole("link", { name: "18:00 저녁 수정하기" }, WAIT);
    fireEvent.pointerDown(row, { clientX: 10, clientY: 10 });
    fireEvent.click(row, { clientX: 10, clientY: 60 });
    expect(screen.queryByRole("dialog", { name: "일정 수정하기" })).toBeNull();
    expect(screen.getByRole("link", { name: "18:00 저녁 수정하기" })).toBeInTheDocument();
  });
});

describe("operator schedule view memory (#710)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("keeps 하루 보기 after leaving for 일정 추가 and coming back", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁", place: "식당", category: "MEAL" });
    await openAs(0);
    const all = await screen.findByRole("button", { name: "행사 전체" }, WAIT);
    expect(all).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "하루 보기" }));
    expect(screen.getByRole("button", { name: "하루 보기" })).toHaveAttribute("aria-pressed", "true");
    cleanup();

    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}/schedule?day=2`]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("button", { name: "하루 보기" }, WAIT)).toHaveAttribute("aria-pressed", "true");
  });
});

describe("operator schedule: 자세히 쓰기 beside the board", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("closes the popover when the full page opens in the 옆 창", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁" });
    await openAs(0);
    const form = await editItem(/저녁 수정하기/);
    fireEvent.click(within(form).getByRole("link", { name: "자세히 쓰기" }));
    expect(await screen.findByLabelText("분류", {}, WAIT)).toBeInTheDocument();
    expect(document.querySelector(".schedule-add")).toBeNull();
    // The board is still there behind the 옆 창.
    expect(document.querySelector(".timetable__column")).not.toBeNull();
  });
});

describe("operator schedule: dragging blocks (#1114)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  // jsdom has no layout: a column's top is 07:00 and clientY counts minutes from there (18:00 is 660).
  const at = (time: string) => {
    const [hours, minutes] = time.split(":").map(Number);
    return hours * 60 + minutes - 7 * 60;
  };

  async function blockOf(name: string) {
    const link = await screen.findByRole("link", { name }, WAIT);
    await waitFor(() => expect(document.querySelector(".timetable__column--pick")).not.toBeNull(), WAIT);
    return { link, block: link.closest("li")! };
  }

  function drag(target: Element, from: number, to: number, extra: { clientX?: number; toX?: number } = {}) {
    fireEvent.pointerDown(target, { button: 0, pointerType: "mouse", clientX: extra.clientX ?? 0, clientY: from });
    fireEvent.pointerMove(target, { pointerType: "mouse", clientX: extra.toX ?? extra.clientX ?? 0, clientY: to });
    fireEvent.pointerUp(target, { button: 0, pointerType: "mouse", clientX: extra.toX ?? extra.clientX ?? 0, clientY: to });
    fireEvent.click(target, { button: 0, clientX: extra.toX ?? extra.clientX ?? 0, clientY: to });
  }

  function itemNamed(title: string) {
    const items = (readScheduleBoard(EVENT, OWNER) as { items: { title: string; day: number; startTime: string; endTime: string | null; slotId: string | null }[] }).items;
    return items.find((item) => item.title === title)!;
  }

  function patches() {
    const bodies: Record<string, unknown>[] = [];
    const listener = ({ request }: { request: Request }) => {
      if (request.method === "PATCH") void request.clone().json().then((body) => bodies.push(body as Record<string, unknown>));
    };
    server.events.on("request:start", listener);
    return bodies;
  }

  it("moves a block an hour later and saves only the time, unpublished and without notifying", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁", place: "식당", category: "MEAL" });
    publishAsOtherOperator(EVENT);
    const sent = patches();
    await openAs(0);
    const { link } = await blockOf("18:00 저녁 수정하기");
    drag(link, at("18:10"), at("19:10"));

    await waitFor(() => expect(screen.getByRole("link", { name: "19:00 저녁 수정하기" })).toHaveTextContent("바뀜 · 공개 안 됨"), WAIT);
    expect(itemNamed("저녁")).toMatchObject({ startTime: "19:00", endTime: "20:00", day: 1 });
    expect(sent[0]).toEqual({ expectedVersion: 1, startTime: "19:00", endTime: "20:00", publish: false, confirmOtherChanges: false, notify: false });
    // Participants still see the published time until 공개, and the editor did not open.
    expect(participantView().items[0]).toMatchObject({ startTime: "18:00" });
    expect(screen.queryByRole("form", { name: "일정 수정하기" })).not.toBeInTheDocument();
  });

  it("changes the end by dragging the bottom edge", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁" });
    await openAs(0);
    const { block } = await blockOf("18:00 저녁 수정하기");
    drag(block.querySelector('[data-edge="end"]')!, at("19:00"), at("19:30"));
    await waitFor(() => expect(itemNamed("저녁")).toMatchObject({ startTime: "18:00", endTime: "19:30" }), WAIT);
    expect(await screen.findByRole("link", { name: "18:00 저녁 수정하기" }, WAIT)).toHaveTextContent("18:00–19:30");
  });

  it("shows where the block lands while dragging, and Esc puts it back", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁" });
    await openAs(0);
    const { link, block } = await blockOf("18:00 저녁 수정하기");
    fireEvent.pointerDown(link, { button: 0, pointerType: "mouse", clientY: at("18:00") });
    fireEvent.pointerMove(link, { pointerType: "mouse", clientY: at("20:00") });
    expect(document.querySelector(".timetable__draft--move")).toHaveTextContent("20:00–21:00");
    expect(block).toHaveClass("timetable__block--lifted");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.querySelector(".timetable__draft--move")).toBeNull();
    fireEvent.pointerUp(link, { button: 0, pointerType: "mouse", clientY: at("20:00") });
    fireEvent.click(link);
    expect(screen.queryByRole("form", { name: "일정 수정하기" })).not.toBeInTheDocument();
    expect(itemNamed("저녁")).toMatchObject({ startTime: "18:00", endTime: "19:00" });
  });

  it("still opens the item on a press that barely moves", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁" });
    await openAs(0);
    const { link } = await blockOf("18:00 저녁 수정하기");
    drag(link, at("18:10"), at("18:10") + 2);
    expect(await screen.findByRole("form", { name: "일정 수정하기" }, WAIT)).toBeInTheDocument();
  });

  it("puts the block back and says why when another operator changed it first", async () => {
    period();
    const id = seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁" });
    await openAs(0);
    const { link } = await blockOf("18:00 저녁 수정하기");
    editAsOtherOperator(EVENT, id, { place: "야외" });
    drag(link, at("18:00"), at("19:00"));
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("그사이 다른 운영자가 이 일정을 고쳐서, 옮기지 않았어요.");
    expect(await screen.findByRole("link", { name: "18:00 저녁 수정하기" }, WAIT)).toHaveTextContent("야외");
    expect(itemNamed("저녁")).toMatchObject({ startTime: "18:00" });
  });

  it("moves a block to another day when days are side by side, and lets go of a 칸 that no longer fits", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "19:30", endTime: "21:00", title: "저녁 집회", category: "WORSHIP", slotId: "opt_d1_worship" });
    await openAs(0);
    const { link } = await blockOf("19:30 저녁 집회 수정하기");
    // Three day columns, 200px wide each.
    document.querySelectorAll(".timetable__column").forEach((column, index) => {
      vi.spyOn(column, "getBoundingClientRect").mockReturnValue({ left: index * 200, right: index * 200 + 200, top: 0, bottom: 2000, width: 200, height: 2000, x: index * 200, y: 0, toJSON: () => ({}) });
    });
    drag(link, at("19:30"), at("20:00"), { clientX: 50, toX: 250 });
    await waitFor(() => expect(itemNamed("저녁 집회")).toMatchObject({ day: 2, startTime: "20:00", endTime: "21:30", slotId: null }), WAIT);
    const second = screen.getByRole("list", { name: "1월 23일 (토)" });
    expect(await within(second).findByRole("link", { name: "20:00 저녁 집회 수정하기" }, WAIT)).toBeInTheDocument();
  });

  it("drags with a finger only after a long press; moving sooner is a scroll", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁" });
    await openAs(0);
    const { link } = await blockOf("18:00 저녁 수정하기");
    fireEvent.pointerDown(link, { button: 0, pointerType: "touch", clientY: at("18:00") });
    fireEvent.pointerMove(link, { pointerType: "touch", clientY: at("18:30") });
    fireEvent.pointerUp(link, { button: 0, pointerType: "touch", clientY: at("18:30") });
    expect(document.querySelector(".timetable__draft--move")).toBeNull();

    const vibrate = vi.fn();
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { vibrate }));
    fireEvent.pointerDown(link, { button: 0, pointerType: "touch", clientY: at("18:00") });
    await waitFor(() => expect(document.querySelector(".timetable__draft--move")).not.toBeNull(), WAIT);
    expect(vibrate).toHaveBeenCalledWith(10);
    fireEvent.pointerMove(link, { pointerType: "touch", clientY: at("18:30") });
    fireEvent.pointerUp(link, { button: 0, pointerType: "touch", clientY: at("18:30") });
    await waitFor(() => expect(itemNamed("저녁")).toMatchObject({ startTime: "18:30", endTime: "19:30" }), WAIT);
  });

  it("still opens the item on a quick tap, and a long press that does not move changes nothing", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁" });
    await openAs(0);
    const { link } = await blockOf("18:00 저녁 수정하기");
    fireEvent.pointerDown(link, { button: 0, pointerType: "touch", clientY: at("18:00") });
    await waitFor(() => expect(document.querySelector(".timetable__draft--move")).not.toBeNull(), WAIT);
    fireEvent.pointerUp(link, { button: 0, pointerType: "touch", clientY: at("18:00") });
    fireEvent.click(link, { button: 0, clientY: at("18:00") });
    expect(screen.queryByRole("form", { name: "일정 수정하기" })).not.toBeInTheDocument();
    expect(itemNamed("저녁")).toMatchObject({ startTime: "18:00", endTime: "19:00" });

    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.pointerDown(link, { button: 0, pointerType: "touch", clientY: at("18:00") });
    fireEvent.pointerUp(link, { button: 0, pointerType: "touch", clientY: at("18:00") });
    fireEvent.click(link, { button: 0, clientY: at("18:00") });
    expect(await screen.findByRole("form", { name: "일정 수정하기" }, WAIT)).toBeInTheDocument();
  });

  it("does not let someone who cannot write drag blocks", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁" });
    await openAs(2);
    await screen.findByText(/일정 쓰기 권한이 없어 일정표만 볼 수 있어요/, {}, WAIT);
    const link = await screen.findByRole("link", { name: "18:00 저녁 보기" }, WAIT);
    expect(link.closest("li")).not.toHaveClass("timetable__block--movable");
    expect(document.querySelector("[data-edge]")).toBeNull();
  });
});

describe("whose schedule (#1112)", () => {
  afterEach(() => {
    sessionStorage.clear();
  });

  function seedAudiences() {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "08:00", endTime: "09:00", title: "아침", category: "MEAL" });
    seedScheduleItem(EVENT, { day: 1, startTime: "13:00", endTime: "14:00", title: "본당 세팅", audience: "STAFF" });
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "운영 회의", audience: "STAFF" });
    seedScheduleItem(EVENT, { day: 1, startTime: "22:00", endTime: "23:00", title: "조장 모임", audience: "LEADERS" });
    seedScheduleItem(EVENT, { day: 2, startTime: "09:00", endTime: "10:00", title: "둘째 날 집회" });
  }

  const dayCount = (day: number) => screen.getByRole("tab", { name: new RegExp(`${day}일차`) }).querySelector(".event-schedule__day-count")!.textContent;
  const columnCount = () => document.querySelector(".event-schedule__column-count")!.textContent;
  const titles = () => Array.from(document.querySelectorAll(".timetable__block .event-schedule__title")).map((node) => node.textContent);

  it("shows what each person sees, and the numbers follow the view", async () => {
    seedAudiences();
    await openAs(0);
    const views = await screen.findByRole("group", { name: "누구의 일정" }, WAIT);
    await screen.findByRole("link", { name: "13:00 본당 세팅 수정하기" }, WAIT);
    expect(within(views).getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
    expect(titles()).toEqual(["아침", "본당 세팅", "운영 회의", "조장 모임"]);
    expect(dayCount(1)).toBe("4");
    expect(columnCount()).toBe("4개 일정");
    // 운영진 일정 stand out in every view.
    expect(screen.getByRole("link", { name: "13:00 본당 세팅 수정하기" }).closest("li")).toHaveClass("event-schedule__block--staff");

    fireEvent.click(within(views).getByRole("button", { name: "참가자" }));
    expect(titles()).toEqual(["아침"]);
    expect(dayCount(1)).toBe("1");
    expect(dayCount(2)).toBe("1");
    expect(columnCount()).toBe("1개 일정");

    fireEvent.click(within(views).getByRole("button", { name: "조장" }));
    expect(titles()).toEqual(["아침", "조장 모임"]);
    expect(dayCount(1)).toBe("2");
    expect(columnCount()).toBe("2개 일정");

    // 운영진: everything stays, the rest faded; the numbers are the staff items.
    fireEvent.click(within(views).getByRole("button", { name: "운영진" }));
    expect(titles()).toEqual(["아침", "본당 세팅", "운영 회의", "조장 모임"]);
    expect(dayCount(1)).toBe("2");
    expect(dayCount(2)).toBe("0");
    expect(columnCount()).toBe("2개 일정");
    expect(screen.getByRole("link", { name: "08:00 아침 수정하기" }).closest("li")).toHaveClass("event-schedule__block--quiet");
    expect(screen.getByRole("link", { name: "22:00 조장 모임 수정하기" }).closest("li")).toHaveClass("event-schedule__block--quiet");
    expect(screen.getByRole("link", { name: "18:00 운영 회의 수정하기" }).closest("li")).not.toHaveClass("event-schedule__block--quiet");
  });

  it("publishes the whole board whatever the view", async () => {
    seedAudiences();
    await openAs(0);
    const views = await screen.findByRole("group", { name: "누구의 일정" }, WAIT);
    fireEvent.click(within(views).getByRole("button", { name: "참가자" }));
    expect(screen.getByText("공개하지 않은 변경 5건 (추가 5)")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "공개" }, WAIT));
    const dialog = await screen.findByRole("dialog", {}, WAIT);
    expect(within(dialog).getByText("새 일정 5건")).toBeInTheDocument();
  });

  it("keeps the view after leaving for 일정 추가 and coming back", async () => {
    seedAudiences();
    await openAs(0);
    const views = await screen.findByRole("group", { name: "누구의 일정" }, WAIT);
    fireEvent.click(within(views).getByRole("button", { name: "조장" }));
    cleanup();

    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}/schedule`]}>
        <App />
      </MemoryRouter>,
    );
    const again = await screen.findByRole("group", { name: "누구의 일정" }, WAIT);
    expect(within(again).getByRole("button", { name: "조장" })).toHaveAttribute("aria-pressed", "true");
    expect(titles()).toEqual(["아침", "조장 모임"]);
  });
});

describe("일정표 abroad (DEC-131)", () => {
  it("tags the board 현지 시각 and gives times with the event zone's offset", async () => {
    period();
    eventById(EVENT)!.timeZone = "Asia/Phnom_Penh";
    seedScheduleItem(EVENT, { day: 1, startTime: "09:30", title: "오전 집회" });
    await openAs(0);
    expect(await screen.findByText("현지 시각", {}, WAIT)).toBeInTheDocument();
    const read = readScheduleBoard(EVENT, OWNER) as { timeZone: string; items: { startsAt: string }[] };
    expect(read.timeZone).toBe("Asia/Phnom_Penh");
    expect(read.items[0].startsAt).toBe("2027-01-22T09:30:00+07:00");
  });

  it("shows no tag in Seoul", async () => {
    period();
    seedScheduleItem(EVENT, { day: 1, startTime: "09:30", title: "오전 집회" });
    await openAs(0);
    expect(await screen.findByRole("link", { name: /오전 집회/ }, WAIT)).toBeInTheDocument();
    expect(screen.queryByText("현지 시각")).not.toBeInTheDocument();
  });
});
