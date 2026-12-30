import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { setFeature } from "../api/eventFeatures";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { publishAsOtherOperator, readCueSheet, saveCueSheet, seedCueSheet, seedScheduleItem, setScheduleItemTeams, setSchedulePeriod } from "../mocks/scheduleStore";
import { server } from "../mocks/server";
import { setOperatorTeam } from "../mocks/taskStore";
import { addTeam } from "../mocks/teamStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const STAFF = localUsers[2].userId;
const WAIT = { timeout: 4000 };
const MINUTE = 60_000;

type Stored = { version: number; cues: { cueId: string; title: string; person: string; minutes: number; note: string; startedAt: string | null }[] };

function cue(title: string, minutes: number, person = "", note = "") {
  return { cueId: crypto.randomUUID(), title, person, minutes, note };
}
function stored(itemId: string): Stored {
  return (readCueSheet(EVENT, itemId, OWNER) as { body: Stored }).body;
}
function titles(itemId: string): string[] {
  return stored(itemId).cues.map((entry) => entry.title);
}
function wide(on: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: on && query.includes("min-width"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
}
function open(itemId: string) {
  render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/schedule/${itemId}/cues`]}>
      <App />
    </MemoryRouter>,
  );
}
async function rows(): Promise<HTMLElement[]> {
  return within(await screen.findByRole("list", { name: "순서" }, WAIT)).getAllByRole("listitem");
}
async function clocks(): Promise<(string | null | undefined)[]> {
  return (await rows()).map((row) => row.querySelector(".cue-sheet__clock")?.textContent);
}

describe("집회 큐시트 (DEC-177)", () => {
  let itemId: string;

  beforeEach(async () => {
    setLifecycle(EVENT, "ACTIVE", 2);
    setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
    itemId = seedScheduleItem(EVENT, { day: 1, startTime: "19:30", endTime: "21:00", title: "저녁 집회", place: "대강당", category: "WORSHIP" });
    wide(true);
    await login({ userId: OWNER });
  });

  it("opens from the item with the number of cues, and shows each start from the lengths", async () => {
    seedCueSheet(itemId, [cue("찬양", 25, "찬양팀"), cue("대표 기도", 5), cue("말씀", 45)]);
    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}/schedule?day=1`]}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click((await screen.findAllByRole("link", { name: /19:30.*저녁 집회/ }, WAIT))[0]);
    const link = await screen.findByRole("link", { name: /큐시트/ }, WAIT);
    expect(link).toHaveTextContent("순서 3개");
    fireEvent.click(link);
    expect(await clocks()).toEqual(["19:30", "19:55", "20:00"]);
    expect(screen.getByText("20:45 종료")).toBeInTheDocument();
    expect(screen.queryByText(/초과/)).not.toBeInTheDocument();
  });

  it("moves the later clocks when a length changes, says how far it runs over, and saves", async () => {
    seedCueSheet(itemId, [cue("찬양", 25), cue("말씀", 60)]);
    open(itemId);
    const field = await screen.findByLabelText("찬양 길이(분)", {}, WAIT);
    fireEvent.change(field, { target: { value: "" } });
    expect(field).toHaveValue("");
    fireEvent.change(field, { target: { value: "35" } });
    expect(await clocks()).toEqual(["19:30", "20:05"]);
    expect(screen.getByText("5분 초과")).toBeInTheDocument();
    await waitFor(() => expect(stored(itemId).cues[0].minutes).toBe(35), WAIT);
  });

  it("starts an empty sheet from the usual parts, and adds one by hand", async () => {
    open(itemId);
    fireEvent.click(await screen.findByRole("button", { name: "찬양" }, WAIT));
    fireEvent.click(screen.getByRole("button", { name: "말씀" }));
    fireEvent.click(screen.getByRole("button", { name: "직접 입력" }));
    const field = screen.getByLabelText("새 순서 이름");
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "특송" } });
    await waitFor(() => expect(titles(itemId)).toEqual(["찬양", "말씀", "특송"]), WAIT);
  });

  it("reorders with the arrow keys on the grip and removes a row", async () => {
    seedCueSheet(itemId, [cue("찬양", 25), cue("기도", 5), cue("말씀", 40)]);
    open(itemId);
    fireEvent.keyDown(await screen.findByRole("button", { name: "말씀 옮기기" }, WAIT), { key: "ArrowUp" });
    expect(await clocks()).toEqual(["19:30", "19:55", "20:35"]);
    fireEvent.click(screen.getByRole("button", { name: "찬양 삭제" }));
    await waitFor(() => expect(titles(itemId)).toEqual(["말씀", "기도"]), WAIT);
  });

  it("copies the order of another 집회", async () => {
    const other = seedScheduleItem(EVENT, { day: 2, startTime: "19:30", endTime: "21:00", title: "둘째 날 집회", category: "WORSHIP" });
    const source = [cue("찬양", 25, "찬양팀"), cue("말씀", 45, "이요한 목사")];
    seedCueSheet(other, source);
    open(itemId);
    fireEvent.click(await screen.findByRole("button", { name: "다른 집회 순서 복사" }, WAIT));
    fireEvent.click(await screen.findByRole("button", { name: /둘째 날 집회.*순서 2개/ }));
    await waitFor(() => expect(titles(itemId)).toEqual(["찬양", "말씀"]), WAIT);
    expect(stored(itemId).cues[1].person).toBe("이요한 목사");
    expect(stored(itemId).cues[0].cueId).not.toBe(source[0].cueId);
  });

  it("edits and moves a cue in a dialog on a phone", async () => {
    wide(false);
    seedCueSheet(itemId, [cue("찬양", 25), cue("말씀", 40)]);
    open(itemId);
    fireEvent.click(await screen.findByRole("button", { name: /찬양/ }, WAIT));
    const dialog = await screen.findByRole("dialog", { name: "찬양" });
    fireEvent.change(within(dialog).getByLabelText("담당 (선택)"), { target: { value: "찬양팀" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "뒤로" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(titles(itemId)).toEqual(["말씀", "찬양"]), WAIT);
    expect(stored(itemId).cues[1].person).toBe("찬양팀");

    fireEvent.click(screen.getByRole("button", { name: "순서 추가" }));
    const fresh = await screen.findByRole("dialog", { name: "순서 추가" });
    expect(within(fresh).getByRole("button", { name: "저장" })).toBeDisabled();
    fireEvent.click(within(fresh).getByRole("button", { name: "취소" }));
    expect(await rows()).toHaveLength(2);
  });

  it("shows the newest sheet when another operator saved first", async () => {
    seedCueSheet(itemId, [cue("찬양", 25)]);
    open(itemId);
    const field = await screen.findByLabelText("찬양 담당", {}, WAIT);
    saveCueSheet(EVENT, itemId, OWNER, { expectedVersion: stored(itemId).version, cues: [cue("여는 찬양", 30)] });
    fireEvent.change(field, { target: { value: "청년부" } });
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("그사이 다른 운영자가 큐시트를 고쳤어요.");
    expect(await screen.findByLabelText("여는 찬양 이름", {}, WAIT)).toBeInTheDocument();
    expect(titles(itemId)).toEqual(["여는 찬양"]);
  });

  it("keeps what was typed when saving fails, and saves it on 다시 시도", async () => {
    seedCueSheet(itemId, [cue("찬양", 25)]);
    open(itemId);
    const field = await screen.findByLabelText("찬양 담당", {}, WAIT);
    server.use(http.put("*/schedule/items/:itemId/cues", () => HttpResponse.error(), { once: true }));
    fireEvent.change(field, { target: { value: "청년부" } });
    const retry = await screen.findByRole("button", { name: "다시 시도" }, WAIT);
    expect(field).toHaveValue("청년부");
    fireEvent.click(retry);
    await waitFor(() => expect(stored(itemId).cues[0].person).toBe("청년부"), WAIT);
  });

  describe("while it runs", () => {
    /** An item that began `ago` minutes back, today. */
    function running(ago: number) {
      const start = new Date(Date.now() - ago * MINUTE + 9 * 60 * MINUTE);
      const day = start.toISOString().slice(0, 10);
      setSchedulePeriod(EVENT, day, day);
      return seedScheduleItem(EVENT, { day: 1, startTime: start.toISOString().slice(11, 16), endTime: null, title: "저녁 집회", category: "WORSHIP" });
    }

    it("starts, goes on and steps back with one press each", async () => {
      const live = running(0);
      seedCueSheet(live, [cue("찬양", 25), cue("말씀", 40)]);
      open(live);
      fireEvent.click(await screen.findByRole("button", { name: "시작" }, WAIT));
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/찬양25분 남음다음 말씀/), WAIT);
      fireEvent.click(screen.getByRole("button", { name: "다음" }));
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/말씀40분 남음/), WAIT);
      expect((await rows())[1]).toHaveAttribute("aria-current", "step");
      expect(screen.queryByRole("button", { name: "다음" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "이전" }));
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/찬양/), WAIT);
      expect(stored(live).cues.map((entry) => entry.startedAt !== null)).toEqual([true, false]);
    });

    it("says how late it is, and a team reads it without the controls", async () => {
      const live = running(50);
      const cues = [cue("찬양", 25, "찬양팀"), cue("말씀", 40)];
      seedCueSheet(live, cues, { [cues[0].cueId]: new Date(Date.now() - 50 * MINUTE).toISOString(), [cues[1].cueId]: new Date(Date.now() - 10 * MINUTE).toISOString() });
      await setFeature(EVENT, "teams", true);
      const team = addTeam(EVENT, "방송팀");
      if (typeof team === "string") throw new Error(team);
      setScheduleItemTeams(EVENT, live, OWNER, { teamIds: [team.teamId] });
      publishAsOtherOperator(EVENT);
      setOperatorTeam(EVENT, STAFF, team.teamId);
      await login({ userId: STAFF });
      open(live);
      expect(await screen.findByText("30분 남음", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent(/^말씀/);
      expect(screen.getByText(/1[45]분 늦음/)).toBeInTheDocument();
      expect(screen.getByText("찬양팀")).toBeInTheDocument();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /다음|이전|순서 추가|삭제/ })).not.toBeInTheDocument();
    });
  });
});
