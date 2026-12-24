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

const ORDER = ["할 일", "조 편성", "숙소", "차량", "회비", "식수 현황", "현장 운영", "설문·회고"];
const card = (name: string) => screen.getByRole("heading", { level: 3, name }).closest("li") as HTMLElement;

describe("기능 더하기 (#1006)", () => {
  it("lists every feature the event uses with a switch for the event OWNER", async () => {
    await login({ userId: localUsers[0].userId });
    open();
    expect(await screen.findByRole("heading", { name: "쓰고 있는 기능" })).toBeInTheDocument();
    for (const name of ["할 일", "조 편성", "숙소", "차량", "식수 현황", "현장 운영", "설문·회고"]) {
      expect(within(card(name)).getByRole("switch")).toHaveAttribute("aria-checked", "true");
    }
    const more = screen.getByRole("heading", { name: "추가할 수 있는 기능" }).closest("section") as HTMLElement;
    expect(within(more).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["회비", "지출", "팀", "질문·답변"]);
    expect(within(card("회비")).getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });

  it("turns a feature off after saying its data stays, and back on opens it", async () => {
    await login({ userId: localUsers[0].userId });
    open();
    await screen.findByRole("heading", { name: "쓰고 있는 기능" });
    fireEvent.click(within(card("조 편성")).getByRole("switch"));
    const dialog = await screen.findByRole("dialog", { name: "조 편성을 끌까요?" });
    expect(dialog).toHaveTextContent("만든 내용은 그대로 두니, 다시 켜면 이어서 쓸 수 있어요.");
    fireEvent.click(within(dialog).getByRole("button", { name: "끄기" }));
    await waitFor(() => expect(within(card("조 편성")).getByRole("switch")).toHaveAttribute("aria-checked", "false"));
    expect((await getEvent(localEvent.eventId)).features).not.toContain("groups");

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
    expect(await screen.findByRole("heading", { level: 1, name: "기능 추가" })).toBeInTheDocument();
  });
});

describe("새 행사는 할 일만 켠 채 시작하고 유형별로 추천한다 (#1007, DEC-127)", () => {
  it("suggests a retreat's usual features, all off, and turns them on together", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createEvent(localSpace.spaceId, { name: "겨울 수련회", eventType: "RETREAT" });
    expect(created.features).toEqual(["tasks"]);
    open(`/events/${created.eventId}/features`);
    const suggested = (await screen.findByRole("heading", { name: "수련회에 추천해요" })).closest("section") as HTMLElement;
    await screen.findByRole("button", { name: "추천 기능 모두 켜기" });
    for (const name of ["조 편성", "숙소", "회비", "식수 현황", "현장 운영"]) {
      expect(within(suggested).getByRole("heading", { level: 3, name })).toBeInTheDocument();
      expect(within(card(name)).getByText("추천")).toBeInTheDocument();
      expect(within(card(name)).getByRole("switch")).toHaveAttribute("aria-checked", "false");
    }
    expect(screen.getByRole("heading", { name: "그 밖의 기능" })).toBeInTheDocument();
    expect(within(card("차량")).queryByText("추천")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "추천 기능 모두 켜기" }));
    await waitFor(() => expect(screen.getAllByRole("switch", { checked: true })).toHaveLength(6));
    expect((await getEvent(created.eventId)).features).toEqual(["groups", "rooms", "meals", "checkin", "tasks", "fees"]);
    expect(screen.queryByRole("heading", { name: "수련회에 추천해요" })).not.toBeInTheDocument();
  });

  it.each([
    ["CAMP", "겨울 캠프", "캠프", ["조 편성", "숙소", "회비", "식수 현황", "현장 운영"]],
    ["BIBLE_SCHOOL", "여름 성경학교", "성경학교", ["조 편성", "식수 현황", "현장 운영"]],
    ["VISION_TRIP", "여름 비전트립", "비전트립", ["조 편성", "숙소", "차량·항공편", "회비", "설문·회고"]],
    ["SHORT_TERM_MISSION", "단기선교", "단기선교", ["조 편성", "숙소", "차량·항공편", "회비", "설문·회고"]],
    ["OUTREACH", "동네 아웃리치", "아웃리치", ["조 편성", "차량", "현장 운영"]],
    ["WORKSHOP", "교사 워크숍", "워크숍", ["회비", "현장 운영", "설문·회고"]],
  ] as const)("suggests %s's own features (#1209)", async (eventType, name, label, expected: readonly string[]) => {
    await login({ userId: localUsers[0].userId });
    const created = await createEvent(localSpace.spaceId, { name, eventType });
    open(`/events/${created.eventId}/features`);
    const suggested = (await screen.findByRole("heading", { name: `${label}에 추천해요` })).closest("section") as HTMLElement;
    expect(within(suggested).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(
      [...expected].sort((a, b) => ORDER.indexOf(a.replace("·항공편", "")) - ORDER.indexOf(b.replace("·항공편", ""))),
    );
  });

  it("leaves 숙소 out for a one-day event (#1209)", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createEvent(localSpace.spaceId, {
      name: "하루 캠프",
      eventType: "CAMP",
      startDate: "2027-05-05",
      endDate: "2027-05-05",
    });
    open(`/events/${created.eventId}/features`);
    const suggested = (await screen.findByRole("heading", { name: "캠프에 추천해요" })).closest("section") as HTMLElement;
    expect(within(suggested).queryByRole("heading", { level: 3, name: "숙소" })).not.toBeInTheDocument();
    expect(within(suggested).getByRole("heading", { level: 3, name: "조 편성" })).toBeInTheDocument();
  });

  it("suggests nothing for 기타 and leaves every feature but 할 일 to add", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createEvent(localSpace.spaceId, { name: "모임", eventType: "OTHER" });
    open(`/events/${created.eventId}/features`);
    expect(await screen.findByRole("heading", { name: "추가할 수 있는 기능" })).toBeInTheDocument();
    expect(screen.queryByText("추천")).not.toBeInTheDocument();
    expect(screen.getAllByRole("switch", { checked: true })).toHaveLength(1);
    expect(within(card("할 일")).getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });
});
