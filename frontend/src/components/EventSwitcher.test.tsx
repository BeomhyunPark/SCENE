import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { createEvent } from "../api/events";
import { setFeature } from "../api/eventFeatures";
import { login } from "../api/session";
import { localEvent, localSpace, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { eventSwitchTarget, switchOrder } from "./eventSwitch";

function sidebar() {
  return within(document.querySelector<HTMLElement>(".operator-shell__sidebar")!);
}

describe("event switch target (#609)", () => {
  it("opens the same menu in the other event", () => {
    expect(eventSwitchTarget("/events/a/groups", "a", "b")).toBe("/events/b/groups");
    expect(eventSwitchTarget("/events/a/notifications", "a", "b")).toBe("/events/b/notifications");
  });

  it("opens the other event's home from its home or a page for one item", () => {
    expect(eventSwitchTarget("/events/a", "a", "b")).toBe("/events/b");
    expect(eventSwitchTarget("/events/a/tasks/t1", "a", "b")).toBe("/events/b");
    expect(eventSwitchTarget("/events/a/participants/setup", "a", "b")).toBe("/events/b");
    expect(eventSwitchTarget("/events/a/areas", "a", "b")).toBe("/events/b");
  });

  it("puts ongoing events first and keeps the order within each state", () => {
    const events = [
      { name: "끝", lifecycleStatus: "ENDED" as const },
      { name: "준비1", lifecycleStatus: "DRAFT" as const },
      { name: "진행", lifecycleStatus: "ACTIVE" as const },
      { name: "준비2", lifecycleStatus: "DRAFT" as const },
    ];
    expect(switchOrder(events).map((event) => event.name)).toEqual(["진행", "준비1", "준비2", "끝"]);
  });
});

describe("event switcher (#609)", () => {
  it("lists this organization's events, keeps the menu, and leads to the event list", async () => {
    await login({ userId: localUsers[0].userId });
    const winter = await createEvent(localSpace.spaceId, { name: "겨울 수련회" });
    setLifecycle(winter.eventId, "ACTIVE", 1);
    // A new event starts with every feature off (#1007); this one uses 조 편성.
    await setFeature(winter.eventId, "groups", true);
    render(
      <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/groups`]}>
        <App />
      </MemoryRouter>,
    );
    await screen.findByRole("button", { name: "행사 Local event" });
    const toggle = sidebar().getByRole("button", { name: "행사 Local event" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    const list = await sidebar().findByRole("list", { name: "내 행사" });
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["겨울 수련회", "Local event"]);
    expect(links[0]).toHaveAttribute("href", `/events/${winter.eventId}/groups`);
    expect(links[1]).toHaveAttribute("aria-current", "page");
    expect(sidebar().getByRole("link", { name: "행사 목록으로" })).toHaveAttribute("href", "/events");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(sidebar().queryByRole("list", { name: "내 행사" })).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();

    fireEvent.click(toggle);
    fireEvent.click(within(await sidebar().findByRole("list", { name: "내 행사" })).getByRole("link", { name: "겨울 수련회" }));
    await screen.findByRole("button", { name: "행사 겨울 수련회" });
    expect(sidebar().getByRole("link", { name: "조 편성" })).toHaveAttribute("aria-current", "page");
  });
});
