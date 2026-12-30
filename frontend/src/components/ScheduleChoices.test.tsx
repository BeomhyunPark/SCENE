import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { seedDemoRoster } from "../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { tableApplications } from "../mocks/participantStore";
import { problem } from "../mocks/problem";
import { choicePeople, pick, readChoices, saveChoices, seedChoices } from "../mocks/scheduleChoiceStore";
import { publishAsOtherOperator, seedScheduleItem, setSchedulePeriod } from "../mocks/scheduleStore";
import { server } from "../mocks/server";
import { revokePermissions } from "../mocks/taskStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };
const BASE = `/api/v1/operator/events/${EVENT}/schedule/items`;

const choice = (title: string, capacity: number, speaker: string | null = null, place: string | null = null) => ({ choiceId: crypto.randomUUID(), title, speaker, place, capacity });
const stored = (itemId: string) => readChoices(EVENT, itemId, { started: false, published: true });

function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("선택 특강 (DEC-189)", () => {
  let itemId: string;
  let path: string;
  let people: string[];

  beforeEach(async () => {
    seedDemoRoster(4);
    setLifecycle(EVENT, "ACTIVE", 2);
    setSchedulePeriod(EVENT, "2036-02-25", "2036-02-27");
    itemId = seedScheduleItem(EVENT, { day: 2, startTime: "14:00", endTime: "15:30", title: "선택 특강" });
    path = `/events/${EVENT}/schedule/${itemId}/choices`;
    people = tableApplications(EVENT).map((row) => row.participantId);
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    await login({ userId: OWNER });
  });

  it("opens from the item, keeps a typed list and leaves out a row with no name", async () => {
    open(`/events/${EVENT}/schedule?day=2`);
    fireEvent.click((await screen.findAllByRole("link", { name: /14:00.*선택 특강/ }, WAIT))[0]);
    fireEvent.click(await screen.findByRole("link", { name: /^선택 특강/ }, WAIT));
    fireEvent.click(await screen.findByRole("button", { name: "특강 추가" }, WAIT));
    expect(screen.queryByRole("switch", { name: "신청 받기" })).not.toBeInTheDocument();
    const name = screen.getByLabelText("새 특강 이름");
    expect(name).toHaveFocus();
    fireEvent.change(name, { target: { value: "기도의 기초" } });
    fireEvent.change(screen.getByLabelText("기도의 기초 강사"), { target: { value: "김은혜" } });
    const seats = screen.getByLabelText("기도의 기초 정원");
    fireEvent.change(seats, { target: { value: "" } });
    fireEvent.change(seats, { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "특강 추가" }));
    // The next one starts with the same seats.
    expect(screen.getByLabelText("새 특강 정원")).toHaveValue("12");
    await waitFor(() => expect(stored(itemId).choices).toMatchObject([{ title: "기도의 기초", speaker: "김은혜", place: null, capacity: 12 }]), WAIT);
    expect(await screen.findByRole("switch", { name: "신청 받기" })).not.toBeChecked();
  });

  it("opens with a notice only when asked, and closes at once", async () => {
    seedChoices(EVENT, itemId, [choice("기도의 기초", 30)], [], false);
    publishAsOtherOperator(EVENT);
    const sent: unknown[] = [];
    server.use(
      http.post(`${BASE}/:itemId/choices/open`, async ({ request }) => {
        sent.push(await request.clone().json());
      }),
    );
    open(path);
    fireEvent.click(await screen.findByRole("switch", { name: "신청 받기" }, WAIT));
    const dialog = screen.getByRole("dialog", { name: "신청을 받을까요?" });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "참가자에게 알림 보내기" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "신청 받기" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "신청 받기" })).toBeChecked());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "신청 받기" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "신청 받기" })).not.toBeChecked());
    expect(sent).toEqual([
      { open: true, notify: false },
      { open: false, notify: false },
    ]);
  });

  it("offers no notice before the timetable is out", async () => {
    seedChoices(EVENT, itemId, [choice("기도의 기초", 30)], [], false);
    open(path);
    fireEvent.click(await screen.findByRole("switch", { name: "신청 받기" }, WAIT));
    const dialog = screen.getByRole("dialog", { name: "신청을 받을까요?" });
    expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent("일정표를 공개하면 참가자가 고를 수 있어요.");
    fireEvent.click(within(dialog).getByRole("button", { name: "신청 받기" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "신청 받기" })).toBeChecked());
    expect(screen.queryByRole("button", { name: "알림 보내기" })).not.toBeInTheDocument();
  });

  it("shows what is taken, tells those who have not picked, and puts one of them in", async () => {
    const full = choice("찬양 인도", 1, "박찬미", "소강당");
    const free = choice("기도의 기초", 5);
    seedChoices(EVENT, itemId, [full, free], []);
    pick(itemId, people[0], full.choiceId);
    publishAsOtherOperator(EVENT);
    open(path);
    const row = (await screen.findByLabelText("찬양 인도 이름", {}, WAIT)).closest("li")!;
    expect(row).toHaveTextContent("마감");
    fireEvent.click(await screen.findByRole("button", { name: "알림 보내기" }));
    expect(await screen.findByText(`${people.length - 1}명에게 알림을 보냈어요.`)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: `아직 고르지 않은 사람 ${people.length - 1}명` }));
    const dialog = await screen.findByRole("dialog", { name: "아직 고르지 않은 사람" });
    const someone = choicePeople(EVENT, itemId).find((person) => person.participantId === people[1])!;
    fireEvent.click(await within(dialog).findByRole("combobox", { name: `${someone.name} 특강` }));
    expect(screen.getByRole("option", { name: "찬양 인도" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("option", { name: "기도의 기초" }));
    await waitFor(() => expect(stored(itemId).choices[1].picked).toBe(1));
    // The name stays where it was, so the next one is not pressed by mistake.
    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: `${someone.name} 특강` })).toHaveTextContent("기도의 기초"));
  });

  it("asks before it removes a 특강 people picked", async () => {
    const taken = choice("기도의 기초", 5);
    seedChoices(EVENT, itemId, [taken, choice("찬양 인도", 5)], []);
    pick(itemId, people[0], taken.choiceId);
    open(path);
    fireEvent.click(await screen.findByRole("button", { name: "찬양 인도 지우기" }, WAIT));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "기도의 기초 지우기" }));
    const dialog = screen.getByRole("dialog", { name: "기도의 기초를 지울까요?" });
    expect(dialog).toHaveTextContent("신청한 1명은 다시 골라야 해요.");
    fireEvent.click(within(dialog).getByRole("button", { name: "지우기" }));
    await waitFor(() => expect(stored(itemId).choices).toEqual([]), WAIT);
  });

  it("keeps the list on screen when it cannot be saved, and starts over after someone else's change", async () => {
    const one = choice("기도의 기초", 5);
    seedChoices(EVENT, itemId, [one], [], false);
    server.use(http.put(`${BASE}/:itemId/choices`, () => HttpResponse.error(), { once: true }));
    open(path);
    const place = await screen.findByLabelText("기도의 기초 장소", {}, WAIT);
    fireEvent.change(place, { target: { value: "소강당" } });
    fireEvent.click(await screen.findByRole("button", { name: "다시 시도" }, WAIT));
    await waitFor(() => expect(stored(itemId).choices[0].place).toBe("소강당"), WAIT);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());

    saveChoices(itemId, stored(itemId).version, [{ ...one, title: "기도 학교" }], false);
    fireEvent.change(place, { target: { value: "본당" } });
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("다른 운영자가 고쳤어요");
    expect(await screen.findByLabelText("기도 학교 이름")).toBeInTheDocument();
    expect(stored(itemId).choices[0].place).toBeNull();
  });

  it("is closed for good once the item began, and read-only without the right to change it", async () => {
    setSchedulePeriod(EVENT, "2026-01-22", "2026-01-24");
    seedChoices(EVENT, itemId, [choice("기도의 기초", 5, "김은혜")], []);
    revokePermissions(EVENT, OWNER, ["SCHEDULE_WRITE"]);
    server.use(http.get(`${BASE}/:itemId/choices/people`, () => problem(403, "FORBIDDEN")));
    open(path);
    expect(await screen.findByText("신청 마감", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "신청 받기" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "특강 추가" })).not.toBeInTheDocument();
    expect(screen.getByText("김은혜")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "기도의 기초 신청한 사람 0명" }));
    expect(await screen.findByText("참가자를 볼 권한이 없어요.")).toBeInTheDocument();
  });
});
