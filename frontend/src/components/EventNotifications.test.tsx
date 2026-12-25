import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import type { ApplicationDetail } from "../api/applications";
import { badgeText } from "../api/operatorNotifications";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { createForm, setAccepting } from "../mocks/formStore";
import { notifyOperators, unreadCount } from "../mocks/notificationStore";
import { setLifecycle } from "../mocks/operatorStore";
import { reviseApplication, submitPublicApplication } from "../mocks/participantStore";
import { createTask, patchTask, revokePermissions } from "../mocks/taskStore";
import { notificationHref } from "./notificationHref";
import { revisionDiff } from "./revisionDiff";
import { MAX_DELAY_MS, nextDelayMs } from "./useOperatorUpdates";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 3000 };

function seedForm() {
  const form = createForm(EVENT, OWNER, {});
  if ("code" in form) throw new Error(form.code);
  setLifecycle(EVENT, "ACTIVE", 1);
  const opened = setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
  if ("code" in opened) throw new Error(opened.code);
  const name = form.fields.find((field) => field.label === "이름")!;
  const phone = form.fields.find((field) => field.label === "전화")!;
  const submitted = submitPublicApplication(EVENT, form.formId, {
    answers: [
      { fieldId: name.fieldId, text: "김하나" },
      { fieldId: phone.fieldId, text: "010-1111-0000" },
    ],
    birthDate: "20050315",
  });
  if ("code" in submitted) throw new Error(submitted.code);
  return { applicationId: submitted.applicationId, nameId: name.fieldId, phoneId: phone.fieldId };
}

function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("polling and badge helpers (#436)", () => {
  it("waits pollAfterSeconds ±20%, doubles per failure and stops at 300s", () => {
    expect(nextDelayMs(15, 0, () => 0)).toBe(12_000);
    expect(nextDelayMs(15, 0, () => 1)).toBe(18_000);
    expect(nextDelayMs(15, 1, () => 0.5)).toBe(30_000);
    expect(nextDelayMs(15, 20, () => 0.5)).toBe(MAX_DELAY_MS);
  });

  it("shows 99+ above 99 and nothing at 0", () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(7)).toBe("7");
    expect(badgeText(100)).toBe("99+");
  });

  it("opens applications, the event and staff notices, and leaves unknown kinds closed", () => {
    const base = { notificationId: "n", seq: 1, title: "t", body: null, important: false, count: 1, createdAt: "", readAt: null };
    expect(notificationHref("e", { ...base, kind: "APPLICATION_REVISED", target: { type: "APPLICATION", id: "a" } })).toBe(
      "/events/e/participants/a",
    );
    expect(notificationHref("e", { ...base, kind: "LIFECYCLE_OVERRIDE", target: { type: "EVENT", id: "e" } })).toBe("/events/e");
    expect(notificationHref("e", { ...base, kind: "STAFF_NOTICE_PUBLISHED", target: { type: "NOTICE", id: "x" } })).toBe("/events/e/notices/x");
    expect(notificationHref("e", { ...base, kind: "STAFF_NOTICE_UPDATED", target: { type: "NOTICE", id: "x" } })).toBe("/events/e/notices/x");
    expect(notificationHref("e", { ...base, kind: "TASK_ASSIGNED", target: { type: "TASK", id: "t" } })).toBe("/events/e/tasks/t");
    expect(notificationHref("e", { ...base, kind: "SOMETHING_NEW", target: { type: "APPLICATION", id: "a" } })).toBeNull();
  });

  it("diffs only the changed questions and keeps a withheld phone withheld on both sides", () => {
    const answer = (fieldId: string, text: string | null) => ({
      fieldId,
      kind: "CUSTOM" as const,
      systemKey: null,
      label: fieldId,
      position: 0,
      answerType: "SHORT_TEXT" as const,
      hidden: false,
      config: {},
      value: text === null ? {} : { text },
      contact: text === null,
      withheld: text === null,
    });
    const detail = (answers: ReturnType<typeof answer>[]) => ({ answers }) as unknown as ApplicationDetail;
    const lines = revisionDiff(
      [
        { key: "FIELD", fieldId: "bus", label: "이동 수단" },
        { key: "FIELD", fieldId: "phone", label: "전화" },
        { key: "FIELD", fieldId: "new", label: "새 질문" },
      ],
      detail([answer("bus", "버스"), answer("phone", null)]),
      detail([answer("bus", "자가용"), answer("phone", null), answer("new", "예")]),
    );
    expect(lines.map((line) => [line.label, line.before, line.after])).toEqual([
      ["이동 수단", "버스", "자가용"],
      ["전화", expect.stringContaining("권한"), expect.stringContaining("권한")],
      ["새 질문", "응답 없음", "예"],
    ]);
  });
});

describe("운영자 알림 (#436)", () => {
  it("tells a new assignee who assigned them and opens the task (#834)", async () => {
    const MANAGER = localUsers[1].userId;
    const task = createTask(EVENT, OWNER, { title: "명찰 인쇄", primaryAssigneeUserId: MANAGER, secondaryAssigneeUserIds: [OWNER] });
    if ("code" in task) throw new Error(task.code);
    // Already an assignee: nothing more. Assigning yourself: nothing.
    patchTask(EVENT, task.taskId, OWNER, { secondaryAssigneeUserIds: [OWNER, MANAGER] });
    await login({ userId: MANAGER });
    openApp(`/events/${EVENT}/notifications`);

    const list = await screen.findByRole("list", { name: "알림 목록" }, WAIT);
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent(`${localUsers[0].displayName}님이 나를 주 담당자로 지정했어요`);
    expect(items[0]).toHaveTextContent("명찰 인쇄");
    expect(within(items[0]).getByRole("link")).toHaveAttribute("href", `/events/${EVENT}/tasks/${task.taskId}`);

    fireEvent.click(within(items[0]).getByRole("link"));
    expect(await screen.findByDisplayValue("명찰 인쇄", {}, WAIT)).toBeInTheDocument();
  });

  it("turns 할 일 배정 off in 알림 설정, and a new assignment then gives nothing (#1212)", async () => {
    const MANAGER = localUsers[1].userId;
    await login({ userId: MANAGER });
    openApp(`/events/${EVENT}/notifications`);
    fireEvent.click(await screen.findByRole("button", { name: "알림 설정" }, WAIT));
    // 설정 opens on this event (#1461).
    const settings = screen.getByRole("dialog", { name: "설정" });
    expect(await within(settings).findByRole("combobox", { name: "행사" }, WAIT)).toHaveTextContent("Local event");
    const task = await within(settings).findByRole("switch", { name: "할 일 배정" }, WAIT);
    expect(task).toHaveAttribute("aria-checked", "true");
    fireEvent.click(task);
    await waitFor(() => expect(screen.getByRole("switch", { name: "할 일 배정" })).toHaveAttribute("aria-checked", "false"), WAIT);
    expect(screen.getByRole("switch", { name: "신청 수정" })).toHaveAttribute("aria-checked", "true");

    const created = createTask(EVENT, OWNER, { title: "현수막", primaryAssigneeUserId: MANAGER });
    if ("code" in created) throw new Error(created.code);
    expect(unreadCount(EVENT, MANAGER)).toBe(0);

    // 전체 off: nothing arrives, the others keep their values and are greyed out.
    expect(screen.getByRole("switch", { name: "전체" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("switch", { name: "전체" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "전체" })).toHaveAttribute("aria-checked", "false"), WAIT);
    expect(screen.getByRole("switch", { name: "신청 수정" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "신청 수정" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "할 일 배정" })).toHaveAttribute("aria-checked", "false");
    notifyOperators(EVENT, [MANAGER], { kind: "STAFF_NOTICE_PUBLISHED", target: { type: "NOTICE", id: "n1" }, title: "공지", body: null });
    expect(unreadCount(EVENT, MANAGER)).toBe(0);
    fireEvent.click(screen.getByRole("switch", { name: "전체" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "신청 수정" })).toBeEnabled(), WAIT);
  });

  it("gives the person who assigned no notification", async () => {
    const task = createTask(EVENT, OWNER, { title: "현수막", primaryAssigneeUserId: OWNER });
    if ("code" in task) throw new Error(task.code);
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/notifications`);
    expect(await screen.findByText(/아직 알림이 없어요/, {}, WAIT)).toBeInTheDocument();
  });

  it("lists merged edits, opens the application, marks it read and clears the badge", async () => {
    const seeded = seedForm();
    const second = reviseApplication(EVENT, seeded.applicationId, { [seeded.nameId]: { text: "김하나둘" } })!;
    const current = reviseApplication(EVENT, second, { [seeded.nameId]: { text: "김셋" } });
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/notifications`);

    const list = await screen.findByRole("list", { name: "알림 목록" }, WAIT);
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("김셋님이 신청 내역을 수정했어요 · 2번");
    expect(items[0]).toHaveTextContent("이름");
    expect(items[0]).not.toHaveTextContent("010");
    // No lead repeating the title (#495); the unread count is the only line above the list.
    expect(screen.queryByText(/나에게 온 알림이에요/)).not.toBeInTheDocument();
    expect(screen.getByText("읽지 않은 알림 1개")).toBeInTheDocument();
    // Badge in the sidebar and the phone bar.
    await waitFor(() => expect(screen.getAllByLabelText("읽지 않은 알림 1개").length).toBeGreaterThan(0), WAIT);

    fireEvent.click(within(items[0]).getByRole("link"));
    expect(await screen.findByRole("heading", { name: "변경 이력" }, WAIT)).toBeInTheDocument();
    expect(current).not.toBe(second);
    // Both edits are in the history; the change of the last one shows before → after.
    fireEvent.click(screen.getAllByRole("button", { name: "변경 전후 보기" })[0]);
    expect(await screen.findByLabelText("3번째 변경 전후", {}, WAIT)).toHaveTextContent(/김하나둘.*김셋/);
    await waitFor(() => expect(screen.queryAllByLabelText("읽지 않은 알림 1개")).toHaveLength(0), WAIT);
  });

  it("shows an unknown kind as plain text and 모두 읽음 reads everything", async () => {
    seedForm();
    notifyOperators(EVENT, [OWNER], { kind: "STAFF_NOTICE_PUBLISHED", target: { type: "NOTICE", id: "n1" }, title: "운영진 공지", body: "7시 모임" });
    notifyOperators(EVENT, [OWNER], { kind: "FUTURE_KIND", target: { type: "THING", id: "x" }, title: "새 종류", body: null });
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/notifications`);

    const list = await screen.findByRole("list", { name: "알림 목록" }, WAIT);
    // The staff notice opens the notice (D3); the unknown kind stays plain text.
    expect(within(list).queryAllByRole("link")).toHaveLength(1);
    expect(within(list).getByText("운영진 공지")).toBeInTheDocument();
    expect(within(list).getByText("새 종류")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "모두 읽음" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "모두 읽음" })).toBeDisabled(), WAIT);
  });

  it("gives an operator without PARTICIPANT_READ no application notification", async () => {
    const seeded = seedForm();
    revokePermissions(EVENT, OWNER, ["PARTICIPANT_READ"]);
    reviseApplication(EVENT, seeded.applicationId, { [seeded.nameId]: { text: "김하나둘" } });
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/notifications`);
    expect(await screen.findByText(/아직 알림이 없어요/, {}, WAIT)).toBeInTheDocument();
  });

  it("raises the badge on the next check while the page stays open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const seeded = seedForm();
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}`);
    await screen.findAllByRole("link", { name: /알림/ }, WAIT);
    expect(screen.queryAllByLabelText(/읽지 않은 알림/)).toHaveLength(0);

    reviseApplication(EVENT, seeded.applicationId, { [seeded.nameId]: { text: "김하나둘" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(19_000);
    });
    await waitFor(() => expect(screen.getAllByLabelText("읽지 않은 알림 1개").length).toBeGreaterThan(0), WAIT);
  });
});
