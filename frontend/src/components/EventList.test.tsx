import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localSpace, localUsers } from "../mocks/fixtures/seed";
import { addEvent, addMembership, addSpace, eventById } from "../mocks/operatorStore";

const OWNER = localUsers[0];

function seed(name: string, lifecycleStatus: "DRAFT" | "ACTIVE" | "ENDED", startDate: string | null = null) {
  addEvent({
    eventId: crypto.randomUUID(),
    spaceId: localSpace.spaceId,
    name,
    lifecycleStatus,
    lifecycleVersion: 0,
    startDate,
    endDate: startDate,
    place: null,
    eventType: null,
  });
}

describe("EventList (#610)", () => {
  it("lists running events first and keeps ended ones as their own group", async () => {
    eventById(localEvent.eventId)!.lifecycleStatus = "ENDED";
    seed("가을 수련회", "ACTIVE", "2026-10-23");
    seed("겨울 수련회", "DRAFT");
    await login({ userId: OWNER.userId });
    render(
      <MemoryRouter initialEntries={["/events"]}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole("link", { name: /가을 수련회/ });
    // No count line and, with one organization, no "OO의 행사" title (#656).
    expect(screen.queryByText(/개의 행사/)).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: /의 행사$/ })).toBeNull();
    const lists = screen.getAllByRole("list").filter((list) => list.classList.contains("event-list__rows"));
    expect(lists).toHaveLength(2);
    const open = within(lists[0]).getAllByRole("link");
    expect(open.map((link) => link.querySelector(".event-list__row-name")?.textContent)).toEqual([
      "가을 수련회",
      "겨울 수련회",
    ]);
    expect(within(open[0]).getByText("진행 중")).toHaveClass("event-list__status--success");
    expect(within(open[0]).getByText("2026. 10. 23")).toBeInTheDocument();
    expect(within(open[1]).getByText("준비 중")).toHaveClass("event-list__status--brand");
    const closed = within(lists[1]).getByRole("link");
    expect(closed).toHaveClass("event-list__row--ended");
    expect(within(closed).getByText(localEvent.name)).toBeInTheDocument();
    expect(within(closed).getByText("종료")).toHaveClass("event-list__status--neutral");
  });

  it("puts the nearest event first and sorts by a pressed column (#1534)", async () => {
    eventById(localEvent.eventId)!.lifecycleStatus = "ENDED";
    const day = (offset: number) => new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    seed("가 먼 행사", "DRAFT", day(60));
    seed("나 날짜 없는 행사", "DRAFT");
    seed("다 가까운 행사", "DRAFT", day(5));
    await login({ userId: OWNER.userId });
    const { container } = render(
      <MemoryRouter initialEntries={["/events"]}>
        <App />
      </MemoryRouter>,
    );
    await screen.findByRole("link", { name: /가까운/ });
    const names = () => [...container.querySelectorAll(".event-list__row-name")].map((name) => name.textContent);
    expect(names()).toEqual(["다 가까운 행사", "가 먼 행사", "나 날짜 없는 행사", localEvent.name]);

    fireEvent.click(screen.getByRole("button", { name: "행사" }));
    await waitFor(() => expect(names()).toEqual(["가 먼 행사", "나 날짜 없는 행사", "다 가까운 행사", localEvent.name]));
    fireEvent.click(screen.getByRole("button", { name: "행사 오름차순" }));
    await waitFor(() => expect(names()).toEqual(["다 가까운 행사", "나 날짜 없는 행사", "가 먼 행사", localEvent.name]));
    fireEvent.click(screen.getByRole("button", { name: "행사 내림차순" }));
    await waitFor(() => expect(names()).toEqual(["다 가까운 행사", "가 먼 행사", "나 날짜 없는 행사", localEvent.name]));
  });

  it("titles the list with the organization only when the operator belongs to two or more (#656)", async () => {
    const other = crypto.randomUUID();
    addSpace(other, "Zeta church");
    addMembership(other, OWNER.userId, "MEMBER");
    await login({ userId: OWNER.userId });
    render(
      <MemoryRouter initialEntries={["/events"]}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { level: 2, name: "Local space의 행사" })).toBeInTheDocument();
    expect(screen.queryByText(/개의 행사/)).toBeNull();
  });

  it("heads the list with column names and leads with a filled 새 행사 button (#888)", async () => {
    seed("가을 수련회", "ACTIVE");
    eventById(localEvent.eventId)!.lifecycleStatus = "ENDED";
    await login({ userId: OWNER.userId });
    const { container } = render(
      <MemoryRouter initialEntries={["/events"]}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole("link", { name: /가을 수련회/ });
    const heads = container.querySelectorAll(".event-list__head");
    expect(heads).toHaveLength(1);
    expect([...heads[0].children].map((cell) => cell.textContent)).toEqual(["행사", "기간", "장소", "상태"]);
    expect(screen.getByRole("link", { name: "새 행사" })).toHaveClass("scene-button--primary");
  });

  it("lets an organization admin trash an ended event and restore it from the trash (#888)", async () => {
    seed("가을 수련회", "ACTIVE");
    eventById(localEvent.eventId)!.lifecycleStatus = "ENDED";
    eventById(localEvent.eventId)!.name = "여름 수련회";
    await login({ userId: OWNER.userId });
    render(
      <MemoryRouter initialEntries={["/events"]}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole("link", { name: /가을 수련회/ });
    // Only the ended row has a menu (the running one is not deletable).
    expect(document.querySelectorAll(".event-list__rows .row-menu__trigger")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "여름 수련회 메뉴" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "삭제" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("30일 동안 휴지통에 보관한 뒤 완전히 지워요. 그 전에는 되살릴 수 있어요.")).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "‘여름 수련회’를 삭제할까요?" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "삭제" }));

    await waitFor(() => expect(screen.queryByRole("link", { name: /여름 수련회/ })).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("휴지통 (1)")).toBeInTheDocument();
    expect(screen.getByText("30일 뒤 삭제")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "되살리기" }));
    expect(await screen.findByRole("link", { name: /여름 수련회/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/휴지통/)).toBeNull());
  });

  it("lets an organization admin delete a preparing event but not a running one (#905)", async () => {
    seed("가을 수련회", "ACTIVE");
    eventById(localEvent.eventId)!.lifecycleStatus = "DRAFT";
    eventById(localEvent.eventId)!.name = "겨울 수련회";
    await login({ userId: OWNER.userId });
    render(
      <MemoryRouter initialEntries={["/events"]}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole("link", { name: /가을 수련회/ });
    // The running row has no menu; the preparing one does.
    expect(screen.queryByRole("button", { name: "가을 수련회 메뉴" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "겨울 수련회 메뉴" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "삭제" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "‘겨울 수련회’를 삭제할까요?" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "삭제" }));

    await waitFor(() => expect(screen.queryByRole("link", { name: /겨울 수련회/ })).toBeNull());
    expect(await screen.findByText("휴지통 (1)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "되살리기" }));
    expect(await screen.findByRole("link", { name: /겨울 수련회/ })).toBeInTheDocument();
    expect(eventById(localEvent.eventId)!.lifecycleStatus).toBe("DRAFT");
  });

  it("shows no menu and no trash to a member who is not an organization admin (#888)", async () => {
    eventById(localEvent.eventId)!.lifecycleStatus = "ENDED";
    await login({ userId: localUsers[2].userId });
    render(
      <MemoryRouter initialEntries={["/events"]}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole("link", { name: new RegExp(localEvent.name) });
    expect(document.querySelector(".event-list__rows .row-menu__trigger")).toBeNull();
    expect(screen.queryByText(/휴지통/)).toBeNull();
  });
});
