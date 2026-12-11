import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { server } from "../../mocks/server";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;

describe("saving one answer cell re-reads the table once (#1166)", () => {
  it("sends one table GET after the save, not two", async () => {
    seedDemoRoster(5);
    await login({ userId: OWNER });
    let reads = 0;
    const count = ({ request }: { request: Request }) => {
      if (request.method === "GET" && new URL(request.url).pathname.endsWith("/applications/table")) reads += 1;
    };
    server.events.on("request:start", count);
    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}/participants`]}>
        <App />
      </MemoryRouter>,
    );
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });
    await waitFor(() => expect(reads).toBeGreaterThan(0));
    const labels = within(grid)
      .getAllByRole("columnheader")
      .map((cell) => cell.querySelector(".roster__label")?.textContent ?? "");
    const c = labels.findIndex((label) => label && label !== "이름" && !/^\d+$/.test(label));
    const cell = grid.querySelector<HTMLElement>(`[data-r="0"][data-c="${c}"]`)!;
    const before = reads;
    const initial = cell.textContent;

    fireEvent.mouseDown(cell);
    fireEvent.keyDown(cell, { key: "Enter" });
    const editor = within(grid).getByRole("textbox");
    fireEvent.change(editor, { target: { value: `${initial}1` } });
    fireEvent.keyDown(editor, { key: "Enter" });

    await waitFor(() => expect(reads).toBeGreaterThan(before));
    await new Promise((resolve) => setTimeout(resolve, 200));
    server.events.removeListener("request:start", count);
    expect(reads - before).toBe(1);
  });
});
