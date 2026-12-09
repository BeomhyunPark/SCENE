import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";

const PATH = `/events/${localEvent.eventId}/participants`;

function openApp() {
  return render(
    <MemoryRouter initialEntries={[PATH]}>
      <App />
    </MemoryRouter>,
  );
}

const rowsOf = () => within(screen.getByRole("table", { name: "신청자 목록" })).getAllByRole("row").slice(1);

describe("명단 보기 방식 (#842)", () => {
  afterEach(() => localStorage.clear());

  it("switches between the sheet and a list that shares the search, and remembers the choice", async () => {
    seedDemoRoster(20);
    await login({ userId: localUsers[0].userId });
    const first = openApp();

    await screen.findByRole("grid", { name: "신청자 명단" });
    const layout = screen.getByRole("radiogroup", { name: "보기 방식" });
    expect(within(layout).getByRole("radio", { name: "스프레드시트" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(within(layout).getByRole("radio", { name: "목록" }));
    expect(screen.queryByRole("grid", { name: "신청자 명단" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "줄 간격" })).not.toBeInTheDocument();
    expect(rowsOf()).toHaveLength(20);

    // The search above the table narrows the list too.
    const name = within(rowsOf()[0]).getByRole("link").textContent!.replace(/^\d+\s+/, "");
    fireEvent.change(screen.getByRole("searchbox", { name: "이름, 연락처, 소속, 메모 검색" }), { target: { value: name } });
    const narrowed = rowsOf();
    expect(narrowed.length).toBeLessThan(20);
    expect(narrowed[0]).toHaveTextContent(name);

    first.unmount();
    openApp();
    expect(await screen.findByRole("table", { name: "신청자 목록" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "목록" })).toHaveAttribute("aria-checked", "true");
  });

  it("is a table: a header row with the sheet's columns, the same cells on every line, and a shared sort", async () => {
    seedDemoRoster(20);
    await login({ userId: localUsers[0].userId });
    localStorage.setItem("scene.roster.layout", "list");
    openApp();

    const table = await screen.findByRole("table", { name: "신청자 목록" });
    const headers = within(table).getAllByRole("columnheader").map((header) => header.textContent);
    expect(headers.slice(0, 6)).toEqual(["참가자", "중그룹", "셀", "연락처", "현재 상태", "조 배정"]);
    for (const row of rowsOf()) expect(within(row).getAllByRole("cell")).toHaveLength(headers.length);
    // No "라벨: 값" pairs on a line any more.
    expect(table.querySelector("dl, dt")).toBeNull();

    // 현재 상태 is a Status pill in the 현장 운영 tone; 도착 is the success tone.
    const states = rowsOf().map((row) => within(row).getAllByRole("cell")[4]);
    const arrived = states.find((cell) => cell.textContent === "도착");
    expect(arrived?.querySelector(".scene-status--success")).not.toBeNull();

    // A header click sorts both views: 현재 상태 twice is descending, 도착 first, and the sheet keeps it.
    const status = within(table).getByRole("columnheader", { name: "현재 상태" });
    fireEvent.click(within(status).getByRole("button"));
    expect(status).toHaveAttribute("aria-sort", "ascending");
    fireEvent.click(within(status).getByRole("button"));
    expect(status).toHaveAttribute("aria-sort", "descending");
    expect(within(rowsOf()[0]).getAllByRole("cell")[4]).toHaveTextContent("도착");

    fireEvent.click(screen.getByRole("radio", { name: "스프레드시트" }));
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });
    expect(within(grid).getByRole("columnheader", { name: /현재 상태/ })).toHaveAttribute("aria-sort", "descending");
    // The sheet's 현재 상태 is the same Status in the same tone.
    expect(grid.querySelector(".scene-status--success")).toHaveTextContent("도착");
  });
});
