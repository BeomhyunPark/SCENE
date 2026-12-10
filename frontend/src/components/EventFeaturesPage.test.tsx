import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { getEvent } from "../api/events";
import { setFeature } from "../api/eventFeatures";
import { localEvent, localUsers } from "../mocks/fixtures/seed";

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
