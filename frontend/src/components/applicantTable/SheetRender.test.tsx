import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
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
