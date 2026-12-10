import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { createEvent, getEvent } from "../api/events";
import { setFeature } from "../api/eventFeatures";
import { localEvent, localSpace, localUsers } from "../mocks/fixtures/seed";

function open(path = `/events/${localEvent.eventId}/features`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const card = (name: string) => screen.getByRole("heading", { level: 3, name }).closest("li") as HTMLElement;

describe("기능 더하기 (#1006)", () => {
  it("lists every feature the event uses with a switch for the event OWNER", async () => {
    await login({ userId: localUsers[0].userId });
    open();
    expect(await screen.findByRole("heading", { name: "쓰는 기능" })).toBeInTheDocument();
    for (const name of ["준비 업무", "조 편성", "숙소", "차량", "식수 현황", "현장 운영", "설문·회고"]) {
      expect(within(card(name)).getByRole("switch")).toHaveAttribute("aria-checked", "true");
    }
    expect(screen.queryByRole("heading", { name: "더할 수 있는 기능" })).not.toBeInTheDocument();
  });

  it("turns a feature off after saying its data stays, and back on opens it", async () => {
    await login({ userId: localUsers[0].userId });
    open();
    await screen.findByRole("heading", { name: "쓰는 기능" });
    fireEvent.click(within(card("조 편성")).getByRole("switch"));
    const dialog = await screen.findByRole("dialog", { name: "조 편성을 끌까요?" });
    expect(dialog).toHaveTextContent("만든 내용은 그대로 남고, 다시 켜면 돌아와요.");
    fireEvent.click(within(dialog).getByRole("button", { name: "끄기" }));
    await screen.findByRole("heading", { name: "더할 수 있는 기능" });
    expect((await getEvent(localEvent.eventId)).features).not.toContain("groups");
    expect(within(card("조 편성")).getByRole("switch")).toHaveAttribute("aria-checked", "false");

    fireEvent.click(within(card("조 편성")).getByRole("switch"));
    expect(await screen.findByRole("heading", { level: 1, name: "조 편성" })).toBeInTheDocument();
    expect((await getEvent(localEvent.eventId)).features).toContain("groups");
  });

  it("says the skeleton alone is enough when nothing is on", async () => {
    await login({ userId: localUsers[0].userId });
    for (const key of ["groups", "rooms", "meals", "rides", "checkin", "tasks", "wrapup"] as const) {
      await setFeature(localEvent.eventId, key, false);
    }
    open();
    expect(await screen.findByText("기본 메뉴만으로 운영하고 있어요. 필요할 때 아래에서 켜세요.")).toBeInTheDocument();
    expect(screen.queryByText(/미완료|준비 중/)).not.toBeInTheDocument();
  });

  it("shows other operators where each feature stands without a switch", async () => {
    await login({ userId: localUsers[0].userId });
    await setFeature(localEvent.eventId, "rides", false);
    await login({ userId: localUsers[1].userId });
    open();
    expect(await screen.findByText("행사 Owner만 기능을 켜고 끌 수 있어요.")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(within(card("차량")).getByText("꺼짐")).toBeInTheDocument();
    expect(within(card("숙소")).getByText("켜짐")).toBeInTheDocument();
  });

  it("opens from the old 다른 기능 시작 address", async () => {
    await login({ userId: localUsers[0].userId });
    open(`/events/${localEvent.eventId}/areas`);
    expect(await screen.findByRole("heading", { level: 1, name: "기능 더하기" })).toBeInTheDocument();
  });
});

describe("새 행사는 기능이 꺼진 채 시작하고 유형별로 추천한다 (#1007)", () => {
  it("suggests a retreat's usual features, all off, and turns them on together", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createEvent(localSpace.spaceId, { name: "겨울 수련회", eventType: "RETREAT" });
    expect(created.features).toEqual([]);
    open(`/events/${created.eventId}/features`);
    const suggested = (await screen.findByRole("heading", { name: "수련회에 추천해요" })).closest("section") as HTMLElement;
    await screen.findByRole("button", { name: "추천 기능 모두 켜기" });
    for (const name of ["조 편성", "숙소", "식수 현황", "현장 운영"]) {
      expect(within(suggested).getByRole("heading", { level: 3, name })).toBeInTheDocument();
      expect(within(card(name)).getByText("추천")).toBeInTheDocument();
      expect(within(card(name)).getByRole("switch")).toHaveAttribute("aria-checked", "false");
    }
    expect(screen.getByRole("heading", { name: "그 밖의 기능" })).toBeInTheDocument();
    expect(within(card("차량")).queryByText("추천")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "추천 기능 모두 켜기" }));
    await waitFor(() => expect(screen.getAllByRole("switch", { checked: true })).toHaveLength(4));
    expect((await getEvent(created.eventId)).features).toEqual(["groups", "rooms", "meals", "checkin"]);
    expect(screen.queryByRole("heading", { name: "수련회에 추천해요" })).not.toBeInTheDocument();
  });

  it.each([
    ["VISION_TRIP", "여름 비전트립"],
    ["CAMP", "겨울 캠프"],
  ] as const)("suggests nothing for %s and leaves every feature to add", async (eventType, name) => {
    await login({ userId: localUsers[0].userId });
    const created = await createEvent(localSpace.spaceId, { name, eventType });
    open(`/events/${created.eventId}/features`);
    expect(await screen.findByRole("heading", { name: "더할 수 있는 기능" })).toBeInTheDocument();
    expect(screen.queryByText("추천")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { checked: true })).not.toBeInTheDocument();
  });

  it("points the new event's home to 기능 더하기 until something is on", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createEvent(localSpace.spaceId, { name: "겨울 수련회", eventType: "RETREAT" });
    open(`/events/${created.eventId}`);
    expect(await screen.findByRole("heading", { name: "수련회에 쓸 기능을 골라 보세요" })).toBeInTheDocument();
    const pick = screen.getByRole("heading", { name: "수련회에 쓸 기능을 골라 보세요" }).closest("section") as HTMLElement;
    expect(within(pick).getByText("조 편성·숙소·식수 현황·현장 운영을 많이 켜요.")).toBeInTheDocument();
    expect(within(pick).getByRole("link", { name: "기능 더하기" })).toHaveAttribute("href", `/events/${created.eventId}/features`);
  });
});
