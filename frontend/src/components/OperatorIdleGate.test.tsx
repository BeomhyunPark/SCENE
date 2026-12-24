import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { announceLocked, IDLE_MS, noteActivity } from "../api/operatorActivity";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";

const EVENT = localEvent.eventId;

afterEach(() => {
  vi.useRealTimers();
  noteActivity();
});

async function openNotices() {
  await login({ userId: localUsers[0].userId });
  render(
    <MemoryRouter initialEntries={[`/events/${EVENT}`]}>
      <App />
    </MemoryRouter>,
  );
}

describe("operator idle lock (#1406)", () => {
  it("covers the screen when the server says it is locked, and keeps what was under it", async () => {
    await openNotices();
    await vi.waitFor(() => expect(document.querySelector(".idle-gate__screen")).not.toBeNull(), { timeout: 4000 });

    act(() => announceLocked());

    const gate = await screen.findByRole("dialog", { name: "잠겼어요" });
    expect(gate).toHaveTextContent("1시간 동안 쓰지 않아 잠갔어요.");
    // The screen is still there, only out of reach.
    expect(document.querySelector(".idle-gate__screen")).toHaveAttribute("inert");

    vi.stubEnv("VITE_API_MOCK", "1");
    fireEvent.click(screen.getByRole("button", { name: "Google로 다시 로그인" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "잠겼어요" })).not.toBeInTheDocument());
    expect(document.querySelector(".idle-gate__screen")).not.toHaveAttribute("inert");
    vi.unstubAllEnvs();
  });

  it("locks on its own clock after an hour without input", async () => {
    await openNotices();
    await vi.waitFor(() => expect(document.querySelector(".idle-gate__screen")).not.toBeNull(), { timeout: 4000 });

    act(() => {
      noteActivity(Date.now() - IDLE_MS);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await screen.findByRole("dialog", { name: "잠겼어요" })).toBeInTheDocument();
  });

  it("does not lock while someone keeps tapping", async () => {
    await openNotices();
    await vi.waitFor(() => expect(document.querySelector(".idle-gate__screen")).not.toBeNull(), { timeout: 4000 });
    act(() => {
      noteActivity(Date.now() - IDLE_MS + 60_000);
    });
    fireEvent.pointerDown(document.body);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.queryByRole("dialog", { name: "잠겼어요" })).not.toBeInTheDocument();
  });
});

describe("time left before the lock (#1406)", () => {
  it("shows mm:ss in the header and starts again on a tap", async () => {
    await openNotices();
    await screen.findByRole("timer", {}, { timeout: 4000 });
    act(() => noteActivity(Date.now() - 30 * 60_000 - 5_000));
    await vi.waitFor(() => expect(screen.getByRole("timer")).toHaveTextContent(/29:5\d/), { timeout: 3000 });
    fireEvent.pointerDown(document.body);
    await vi.waitFor(() => expect(screen.getByRole("timer")).toHaveTextContent(/59:5\d/), { timeout: 3000 });
  });
});
