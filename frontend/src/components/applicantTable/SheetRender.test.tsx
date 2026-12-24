import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";

const drawn = vi.hoisted(() => ({ rows: [] as number[] }));
vi.mock("./DataCell", async (original) => {
  const real = await original<typeof import("./DataCell")>();
  const Cell = real.DataCell as unknown as (props: { r: number }) => React.ReactNode;
  return {
    ...real,
    // Not memoized: it counts whether the row asked for its cells again.
    DataCell: (props: { r: number }) => {
      drawn.rows.push(props.r);
      return <Cell {...props} />;
    },
  };
});

beforeEach(() => {
  drawn.rows = [];
});

afterEach(() => vi.restoreAllMocks());

it("never draws the rows below the screen while a long sheet opens", async () => {
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(700);
  seedDemoRoster(200);
  await login({ userId: localUsers[0].userId });
  render(
    <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/participants`]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByRole("grid", { name: "신청자 명단" });
  expect(drawn.rows).toContain(0);
  expect(Math.max(...drawn.rows)).toBeLessThan(40);
});

it("draws the sheet once on opening, and not again for a filter panel or a column width", async () => {
  seedDemoRoster(20);
  await login({ userId: localUsers[0].userId });
  render(
    <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/participants`]}>
      <App />
    </MemoryRouter>,
  );
  const grid = await screen.findByRole("grid", { name: "신청자 명단" });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const cells = grid.querySelectorAll("[data-r][data-c]").length;
  expect(drawn.rows).toHaveLength(cells);

  drawn.rows = [];
  fireEvent.click(within(grid).getByRole("button", { name: "현재 상태 열 메뉴" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "필터" }));
  expect(screen.getByRole("group", { name: "필터" })).toBeInTheDocument();
  expect(drawn.rows).toEqual([]);

  const handle = within(grid).getByRole("separator", { name: "셀 열 너비" });
  const width = Number(handle.getAttribute("aria-valuenow"));
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(Number(handle.getAttribute("aria-valuenow"))).toBe(width + 16);
  expect(drawn.rows).toEqual([]);
});

it("draws only the two rows a click changes, not the whole sheet (#1448)", async () => {
  seedDemoRoster(20);
  await login({ userId: localUsers[0].userId });
  render(
    <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/participants`]}>
      <App />
    </MemoryRouter>,
  );
  const grid = await screen.findByRole("grid", { name: "신청자 명단" });
  await within(grid).findAllByRole("row");
  await new Promise((resolve) => setTimeout(resolve, 200));
  drawn.rows = [];
  fireEvent.mouseDown(grid.querySelector('[data-r="5"][data-c="2"]')!);
  fireEvent.mouseUp(document);
  expect([...new Set(drawn.rows)].sort((a, b) => a - b)).toEqual([0, 5]);
});
