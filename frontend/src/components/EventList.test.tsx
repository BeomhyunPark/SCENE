import { render, screen, within } from "@testing-library/react";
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
});
