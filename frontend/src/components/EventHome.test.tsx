import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { createForm, setAccepting } from "../mocks/formStore";
import { DAY_REACHED, setLifecycle, setStartDate } from "../mocks/operatorStore";
import { reviseApplication, submitPublicApplication } from "../mocks/participantStore";

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };

/** The sidebar hides under 1024px; the event home is the way into 현장 운영 on a phone (#286). */
describe("event home shortcut to 현장 운영", () => {
  async function openHome(status: "DRAFT" | "ACTIVE" | "ENDED") {
    setLifecycle(EVENT, status, 2);
    await login({ userId: localUsers[0].userId });
    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}`]}>
        <App />
      </MemoryRouter>,
    );
  }

  it("links an ACTIVE event home to 현장 운영", async () => {
    setStartDate(EVENT, DAY_REACHED);
    await openHome("ACTIVE");
    // The 현장 운영 cell of the summary strip carries the arrival count (#485).
    const link = await screen.findByRole("link", { name: /^현장 운영.*미도착/ }, WAIT);
    expect(link).toHaveAttribute("href", `/events/${EVENT}/field`);
    fireEvent.click(link);
    expect(await screen.findByRole("button", { name: "QR 스캔" }, WAIT)).toBeInTheDocument();
  });

  it.each([
    ["2999-01-22", /^현장 운영\s*1월 22일부터\s*체크인할 수 있어요$/],
    [null, /^현장 운영\s*날짜 없음\s*날짜를 정하면 체크인할 수 있어요$/],
    ["2026-01-01", /^현장 운영\s*기간 끝남\s*체크인할 수 없어요$/, "2026-01-03"],
  ] as const)("says why check-in is closed instead of an arrival count outside the event days (start %s, #901)", async (startDate, name, endDate?: string) => {
    setStartDate(EVENT, startDate, endDate ?? null);
    await openHome("ACTIVE");
    const link = await screen.findByRole("link", { name }, WAIT);
    expect(link).toHaveAttribute("href", `/events/${EVENT}/field`);
    expect(link).not.toHaveTextContent(/미도착|\//);
  });

  it.each(["DRAFT", "ENDED"] as const)("has no shortcut on a %s event", async (status) => {
    await openHome(status);
    await screen.findByRole("link", { name: "행사 설정" }, WAIT);
    const stats = screen.getByRole("region", { name: "운영 요약" });
    expect(within(stats).queryByRole("link", { name: /^현장 운영/ })).not.toBeInTheDocument();
  });
});

/** Figma 「02 행사 홈 · v2.0 Candidate」 (#467): one summary strip that is also the shortcuts (#485), and sections. */
describe("event home dashboard", () => {
  async function openHome(status: "DRAFT" | "ACTIVE" | "ENDED") {
    setLifecycle(EVENT, status, 2);
    await login({ userId: localUsers[0].userId });
    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}`]}>
        <App />
      </MemoryRouter>,
    );
    return screen.findByRole("region", { name: "운영 요약" }, WAIT);
  }

  it("keeps every way in from the home of a new event, with nothing awkward at zero", async () => {
    const stats = await openHome("DRAFT");
    expect(await within(stats).findByRole("link", { name: /^참가자.*0명/ }, WAIT)).toHaveAttribute(
      "href",
      `/events/${EVENT}/participants`,
    );
    expect(within(stats).getByRole("link", { name: "신청 집계" })).toHaveAttribute("href", `/events/${EVENT}/participants/summary`);
    expect(within(stats).getByRole("link", { name: /^준비 업무/ })).toHaveAttribute("href", `/events/${EVENT}/tasks`);
    expect(within(stats).getByRole("link", { name: /^일정/ })).toHaveAttribute("href", `/events/${EVENT}/schedule`);
    expect(within(stats).getByRole("link", { name: /^변경 요청/ })).toHaveAttribute("href", `/events/${EVENT}/notifications`);
    // The mock seeds one open task (안내문 출력); it opens its own detail.
    const now = screen.getByRole("region", { name: "준비 업무" });
    expect(await within(now).findByRole("link", { name: /안내문 출력.*담당 미정.*할 일/ }, WAIT)).toHaveAttribute(
      "href",
      expect.stringMatching(new RegExp(`^/events/${EVENT}/tasks/`)),
    );
    // The seeded event starts later, so the home leads with 준비 업무 and no 다가오는 일정.
    expect(screen.queryByRole("heading", { name: "다가오는 일정" })).not.toBeInTheDocument();
    expect(screen.queryByText("필요한 업무부터 시작해 보세요.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "다른 기능 시작" })).not.toBeInTheDocument();

    // No second set of fixed shortcut cards: each area is reached once, from the strip (#485). The 바로가기
    // row (#1118) holds only what this operator picked, so it starts with no links.
    expect(within(screen.getByRole("navigation", { name: "바로가기" })).queryByRole("link")).not.toBeInTheDocument();
    // The sidebar always has 준비 업무 too (#517), so count inside the page body.
    expect(within(screen.getByRole("main")).getAllByRole("link", { name: /^준비 업무/ })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "모두 보기" })).toHaveAttribute("href", `/events/${EVENT}/notices`);
  });

  it("leaves 다가오는 일정 off the home before the first event day", async () => {
    setStartDate(EVENT, "2999-01-22");
    await openHome("ACTIVE");
    expect(await screen.findByRole("heading", { name: "준비 업무" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "다가오는 일정" })).not.toBeInTheDocument();
  });

  it("shows 다가오는 일정 once the event days come", async () => {
    setStartDate(EVENT, DAY_REACHED);
    await openHome("ACTIVE");
    expect(await screen.findByRole("heading", { name: "다가오는 일정" }, WAIT)).toBeInTheDocument();
  });

  it("has no 회고 link while the event runs", async () => {
    await openHome("ACTIVE");
    expect(screen.queryByRole("link", { name: "회고" })).not.toBeInTheDocument();
  });

  it("drops 준비 업무 and 다가오는 일정 on an ended event and leads to 회고 from 지금 할 일", async () => {
    await openHome("ENDED");
    // The 회고 way in is one 지금 할 일 line now, not a second band saying the same (#1077).
    const next = await screen.findByRole("region", { name: "지금 할 일" }, WAIT);
    expect(within(next).getByText("운영진 회고를 남기세요")).toBeInTheDocument();
    expect(within(next).getByRole("button", { name: "회고" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "행사가 종료됐어요" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "회고" })).toHaveLength(1);
    expect(screen.queryByText("회고를 남길 수 있어요.")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "준비 업무" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "다가오는 일정" })).not.toBeInTheDocument();
  });

  // #713: 알림 merges one participant's repeated edits into one line (" · 2번"); the home counts those lines too.
  it("counts 변경 요청 in 알림 lines, so one application edited twice is 1건", async () => {
    const owner = localUsers[0].userId;
    const form = createForm(EVENT, owner, {});
    if ("code" in form) throw new Error(form.code);
    setLifecycle(EVENT, "ACTIVE", 1);
    setAccepting(EVENT, form.formId, owner, { acceptingApplications: true });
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
    const second = reviseApplication(EVENT, submitted.applicationId, { [name.fieldId]: { text: "김하나둘" } })!;
    reviseApplication(EVENT, second, { [name.fieldId]: { text: "김셋" } });

    const stats = await openHome("ACTIVE");
    expect(await within(stats).findByRole("link", { name: /^변경 요청.*1건.*미확인 1/ }, WAIT)).toBeInTheDocument();
    expect(within(stats).queryByRole("link", { name: /^변경 요청.*2건/ })).not.toBeInTheDocument();
  });
});
