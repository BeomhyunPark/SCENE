import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import type { HistoryEntry } from "../api/history";
import { RETREAT, seedRetreat } from "../test/summarySeed";
import { login } from "../api/session";
import { cancel, checkIn } from "../mocks/checkInStore";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { createForm, setAccepting } from "../mocks/formStore";
import { DAY_REACHED, setLifecycle, setStartDate } from "../mocks/operatorStore";
import { checkInCandidates, submitPublicApplication } from "../mocks/participantStore";
import { historyAction, historyActor, historyHref } from "./eventHistory";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const MANAGER = localUsers[1].userId;
const STAFF = localUsers[2].userId;
const WAIT = { timeout: 3000 };

function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

/** One participant who applied through the mock form, so their line opens a 신청 상세. */
function applied(name: string): { participantId: string; applicationId: string } {
  const form = createForm(EVENT, OWNER, {});
  if ("code" in form) throw new Error(form.code);
  setLifecycle(EVENT, "ACTIVE", 1);
  setStartDate(EVENT, DAY_REACHED);
  const opened = setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
  if ("code" in opened) throw new Error(opened.code);
  const nameField = form.fields.find((field) => field.label === "이름")!;
  const phoneField = form.fields.find((field) => field.label === "전화")!;
  const submitted = submitPublicApplication(EVENT, form.formId, {
    answers: [
      { fieldId: nameField.fieldId, text: name },
      { fieldId: phoneField.fieldId, text: "010-1111-0000" },
    ],
    birthDate: "20050315",
  });
  if ("code" in submitted) throw new Error(submitted.code);
  const participantId = checkInCandidates(EVENT).find((row) => row.name === name)!.participantId;
  return { participantId, applicationId: submitted.applicationId };
}

const base: HistoryEntry = {
  entryId: "x",
  kind: "CHECKED_IN",
  category: "CHECKIN",
  occurredAt: "2027-01-22T05:05:00Z",
  actor: { type: "OPERATOR", name: "박운영" },
  participant: { participantId: "p", applicationId: "a", name: "김하나" },
  from: null,
  to: null,
  notice: null,
  changedFields: [],
  changes: [],
};

describe("history line text (I7 #280)", () => {
  it("says what changed with names only", () => {
    expect(historyAction({ ...base, kind: "CHECKIN_CANCELLED" })).toBe("체크인 취소");
    expect(historyAction({ ...base, kind: "GROUP_MOVED", category: "GROUP", from: "1조", to: null })).toBe("조 이동 · 1조 → 미배정");
    expect(historyAction({ ...base, kind: "GROUP_LEADER_SET", category: "GROUP", to: "2조" })).toBe("2조 조장 지정");
    expect(historyAction({ ...base, kind: "ROOM_MOVED", category: "ROOM", from: null, to: "201호" })).toBe("방 이동 · 미배정 → 201호");
    expect(historyAction({ ...base, kind: "APPLICATION_REVISED", category: "APPLICATION", changedFields: ["식사", "숙박"] })).toBe(
      "신청 수정 · 식사, 숙박",
    );
    expect(
      historyAction({ ...base, kind: "NOTICE_UPDATED", category: "PUBLICATION", participant: null, notice: { noticeId: "n", title: "버스" } }),
    ).toBe("공지 수정 · 버스");
    expect(
      historyAction({
        ...base,
        kind: "EVENT_DATES_SHIFTED",
        category: "PUBLICATION",
        participant: null,
        changedFields: ["2027-01-22~2027-01-24", "2027-02-26~2027-02-28"],
      }),
    ).toBe("행사 날짜 이동 · 1/22~1/24 → 2/26~2/28");
    expect(historyAction({ ...base, kind: "SOMETHING_NEW" })).toBe("변경");
    expect(historyActor({ ...base, actor: { type: "PARTICIPANT", name: "김하나" } })).toBe("본인");
  });

  it("opens the person, the notice or the published screen", () => {
    expect(historyHref("e", base)).toBe("/events/e/participants/a");
    const none = { ...base, participant: null };
    expect(historyHref("e", { ...none, kind: "NOTICE_PUBLISHED", notice: { noticeId: "n", title: null } })).toBe("/events/e/notices/n");
    expect(historyHref("e", { ...none, kind: "GROUPS_PUBLISHED" })).toBe("/events/e/groups");
    expect(historyHref("e", { ...none, kind: "ROOMS_PUBLISHED" })).toBe("/events/e/rooms");
    expect(historyHref("e", { ...none, kind: "SCHEDULE_PUBLISHED" })).toBe("/events/e/schedule");
    expect(historyHref("e", { ...none, kind: "EVENT_DATES_SHIFTED" })).toBe("/events/e/settings");
    expect(historyHref("e", { ...base, participant: { participantId: "p", applicationId: null, name: null } })).toBeNull();
  });
});

describe("기록 screen (I7 #280)", () => {
  it("lists who changed what newest first, filters by kind and opens the person", async () => {
    const kim = applied("김하나");
    expect("code" in checkIn(EVENT, OWNER, "k-1", { mode: "MANUAL", participantId: kim.participantId })).toBe(false);
    const done = checkIn(EVENT, OWNER, "k-2", { mode: "MANUAL", participantId: kim.participantId });
    const checkInId = "checkIn" in done && done.checkIn ? done.checkIn.checkInId : "";
    cancel(EVENT, checkInId, MANAGER, "c-1", { reason: "잘못 찍음" });
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/history`);

    const list = await screen.findByRole("list", { name: "기록 목록" }, WAIT);
    const lines = within(list).getAllByRole("listitem");
    // The cancel is the newest line, then the check-in, then the seeded demo.
    expect(lines[0]).toHaveTextContent("김하나 체크인 취소");
    expect(lines[0]).toHaveTextContent("Local manager ·");
    expect(lines[1]).toHaveTextContent("김하나 체크인");
    expect(lines[1]).toHaveTextContent("Local owner ·");
    expect(list).not.toHaveTextContent("잘못 찍음");
    expect(list).toHaveTextContent("박서준 조 이동 · 1조 → 3조");
    // With the answers (#1279) each changed question is its own line: before → after.
    expect(list).toHaveTextContent("이수아 신청 수정이동 수단교회 버스 → 자차식사응답 없음 → 금 저녁, 토 아침");
    expect(list).toHaveTextContent("본인 ·");
    expect(list).toHaveTextContent("일정표 공개");

    fireEvent.click(screen.getByRole("button", { name: "공개" }));
    expect(screen.getByRole("button", { name: "공개" })).toHaveAttribute("aria-pressed", "true");
    const published = await screen.findByRole("list", { name: "기록 목록" }, WAIT);
    await within(published).findByText("일정표 공개", undefined, WAIT);
    expect(published).not.toHaveTextContent("체크인");
    expect(published).not.toHaveTextContent("조 이동");

    fireEvent.click(screen.getByRole("button", { name: "체크인" }));
    const checks = await screen.findByRole("list", { name: "기록 목록" }, WAIT);
    await within(checks).findByText("체크인 취소", { exact: false }, WAIT);
    expect(within(checks).getAllByRole("listitem")).toHaveLength(2);

    fireEvent.click(within(checks).getAllByRole("link")[0]);
    expect(await screen.findByRole("heading", { name: "김하나" }, WAIT)).toBeInTheDocument();
  });

  it("says what fills an empty 기록, and keeps the plain line under a filter (#1295)", async () => {
    seedRetreat(null);
    await login({ userId: OWNER });
    openApp(`/events/${RETREAT}/history`);
    expect(await screen.findByText(/아직 기록이 없어요\./, {}, WAIT)).toHaveTextContent("신청이나 설정을 바꾸면 여기에 남아요.");
    fireEvent.click(screen.getByRole("button", { name: "체크인" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/^아직 기록이 없어요\.$/), WAIT);
  });

  it("puts 기록 in the event menu after 알림 (Figma P07-01)", async () => {
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/history`);
    await screen.findByRole("list", { name: "기록 목록" }, WAIT);
    const sidebar = screen.getByRole("navigation", { name: "운영 메뉴" });
    const link = within(sidebar).getByRole("link", { name: "기록" });
    expect(link).toHaveAttribute("href", `/events/${EVENT}/history`);
    expect(link).toHaveAttribute("aria-current", "page");
    const names = within(sidebar)
      .getAllByRole("link")
      .map((item) => item.textContent);
    expect(names.indexOf("기록")).toBe(names.indexOf("알림") + 1);
  });

  it("tells STAFF they cannot see it", async () => {
    await login({ userId: STAFF });
    openApp(`/events/${EVENT}/history`);
    expect(await screen.findByText("기록을 볼 권한이 없어요. 행사 Owner에게 요청해 주세요.", undefined, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "기록 목록" })).not.toBeInTheDocument();
  });
});
