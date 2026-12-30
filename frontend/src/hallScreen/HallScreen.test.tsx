import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { noteActivity } from "../api/operatorActivity";
import { login } from "../api/session";
import { readEventDesign, writeEventDesign } from "../mocks/eventDesignStore";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { seedScheduleItem, setSchedulePeriod } from "../mocks/scheduleStore";
import { server } from "../mocks/server";
import { hallTemplate } from "./hallDesign";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const STAFF = localUsers[2].userId;
const WAIT = { timeout: 4000 };
const START = Date.parse("2027-01-22T19:30:00+09:00");

function open(path: string) {
  return render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/schedule/${path}`]}>
      <App />
    </MemoryRouter>,
  );
}
function shown(): string {
  return document.querySelector(".hall__stage")?.textContent ?? "";
}

describe("집회장 큰 화면 (DEC-186)", () => {
  let itemId: string;

  beforeEach(async () => {
    setLifecycle(EVENT, "ACTIVE", 2);
    setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
    itemId = seedScheduleItem(EVENT, { day: 1, startTime: "19:30", endTime: "21:30", title: "저녁 집회", place: "대강당", category: "WORSHIP" });
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function at(ms: number, userId = OWNER) {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: ms });
    noteActivity(ms);
    await login({ userId });
  }

  it("counts down to the start, then shows the hours", async () => {
    await at(START - 2_000);
    open(`${itemId}/screen`);
    await waitFor(() => expect(shown()).toContain("저녁 집회"), WAIT);
    expect(shown()).toMatch(/0:0[12]19:30 시작/);
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(shown()).toBe("저녁 집회19:30–21:30");
  });

  it("stays up and keeps counting past the hour that locks other screens, also when the server says so", async () => {
    await at(START - 100 * 60_000);
    open(`${itemId}/screen`);
    await waitFor(() => expect(shown()).toContain("1:"), WAIT);
    server.use(http.get("/api/v1/operator/*", () => HttpResponse.json({ code: "OPERATOR_LOCKED" }, { status: 403 })));
    await act(() => vi.advanceTimersByTimeAsync(70 * 60_000));
    expect(shown()).toMatch(/저녁 집회(30:00|29:5\d)19:30 시작/);
    expect(screen.queryByText("잠겼어요")).not.toBeInTheDocument();
  });

  it("follows a new time and a new design without a reload", async () => {
    await at(START - 10 * 60_000);
    open(`${itemId}/screen`);
    await waitFor(() => expect(shown()).toContain("19:30 시작"), WAIT);
    const design = hallTemplate();
    design.front.elements.push({ id: "org", type: "text", x: 5, y: 75, w: 60, h: 8, text: "{행사 이름}", font: "gothic", size: 12, weight: 700, color: "#ffffff", letterSpacing: 0, lineHeight: 1.2, align: "left", fit: false });
    writeEventDesign(EVENT, "hall-screen", OWNER, design, 0);
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    await waitFor(() => expect(shown()).toContain(localEvent.name), WAIT);
  });

  it("offers the design only to who may change the timetable", async () => {
    await at(START - 60_000);
    const first = open(`${itemId}/screen`);
    expect(await screen.findByRole("link", { name: "디자인 바꾸기" }, WAIT)).toHaveAttribute("href", `/events/${EVENT}/schedule/${itemId}/screen/design`);
    first.unmount();
    await login({ userId: STAFF });
    open(`${itemId}/screen`);
    await waitFor(() => expect(shown()).toContain("저녁 집회"), WAIT);
    expect(screen.queryByRole("link", { name: "디자인 바꾸기" })).not.toBeInTheDocument();
  });

  it("opens from the 큐시트 in its own window", async () => {
    await login({ userId: OWNER });
    open(`${itemId}/cues`);
    const link = await screen.findByRole("link", { name: "큰 화면" }, WAIT);
    expect(link).toHaveAttribute("href", `/events/${EVENT}/schedule/${itemId}/screen`);
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("changes the design in the name tag's editor and saves it for the event", async () => {
    await login({ userId: OWNER });
    open(`${itemId}/screen/design`);
    const canvas = await screen.findByTestId("name-tag-canvas", {}, WAIT);
    expect(canvas).toHaveTextContent("저녁 집회12:3419:30 시작");
    expect(screen.queryByText("뒷면")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "시간표" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("카드 크기")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "집회 정보" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "조직 이름" }));
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("저장했어요", {}, WAIT)).toBeInTheDocument();
    const stored = readEventDesign(EVENT, "hall-screen", OWNER);
    expect(JSON.stringify("document" in stored && stored.document)).toContain("{조직 이름}");
    fireEvent.click(screen.getByRole("button", { name: "기본 디자인으로" }));
    expect(canvas).toHaveTextContent("저녁 집회12:3419:30 시작");
    expect(screen.getByText("저장 안 됨")).toBeInTheDocument();
  });
});
