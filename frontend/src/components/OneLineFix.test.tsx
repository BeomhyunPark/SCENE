import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import type { OneLinePerson, OneLinePreview, OneLineRow } from "../api/oneLine";
import { login } from "../api/session";
import { seedDemoRoster } from "../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { applySetup, eventFormDetail } from "../mocks/formStore";
import { roomBoardPeople } from "../mocks/groupStore";
import { setLifecycle } from "../mocks/operatorStore";
import { submittedApplication, submittedApplicationIdOf } from "../mocks/participantStore";
import { assignRides, createRide, publishRides, readRideBoard } from "../mocks/rideBoardStore";
import { placeAsOtherOperator, roomOf, seedRooms } from "../mocks/roomBoardStore";
import { problem } from "../mocks/problem";
import { server } from "../mocks/server";
import { OneLineFix } from "./OneLineFix";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };
const BASE = `/api/v1/operator/events/${EVENT}/one-line`;

const card = () => screen.findByRole("region", { name: "참가자 빠른 수정" }, WAIT);
const input = () => screen.getByRole("textbox", { name: "바뀐 내용" });

function send(line: string) {
  fireEvent.change(input(), { target: { value: line } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
}

function row(over: Partial<OneLineRow>): OneLineRow {
  return { kind: "RIDE", label: "갈 때 차량", before: "1호차", after: null, blocked: null, warning: null, changes: [], ...over };
}

function person(over: Partial<OneLinePerson>): OneLinePerson {
  return { participantId: "p1", applicationId: "a1", name: "김하늘", cohort: "88", group: "1조", withdraw: false, note: null, rows: [], ...over };
}

const none: OneLinePreview = { message: null, question: null, people: [] };

describe("참가자 빠른 수정 card (DEC-179)", () => {
  let bodies: unknown[];
  let applied: { changes: unknown[] }[];

  /** A server whose previews come back in order and whose apply answers `undo`. */
  function answers(...previews: Partial<OneLinePreview>[]) {
    server.use(
      http.get(BASE, () => HttpResponse.json({ available: true })),
      http.post(BASE, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ ...none, ...previews.shift() });
      }),
      http.post(`${BASE}/apply`, async ({ request }) => {
        applied.push((await request.json()) as { changes: unknown[] });
        return HttpResponse.json({ undo: [{ type: "RIDE", back: applied.length }], ridesUnpublished: applied.length === 1, roomsUnpublished: false });
      }),
    );
  }

  async function open() {
    await login({ userId: OWNER });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <OneLineFix eventId={EVENT} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    return card();
  }

  beforeEach(() => {
    bodies = [];
    applied = [];
  });

  it("applies only the rows left checked, puts them back, and links to the board that now differs", async () => {
    const attendance = { type: "ANSWERS", n: 1 };
    const ride = { type: "RIDE", n: 2 };
    answers({
      people: [
        person({
          rows: [
            row({ kind: "ATTENDANCE", label: "참석", before: "전체 참석", after: "23일(토) 저녁부터", changes: [attendance] }),
            row({ after: "미배정", changes: [ride] }),
            row({ kind: "ROOM", label: "방", before: "은혜관 203호" }),
          ],
        }),
      ],
    });
    const region = await open();
    send("  하늘이 내일 저녁에 온대 ");
    const boxes = await within(region).findAllByRole("checkbox", {}, WAIT);
    expect(bodies).toEqual([{ text: "하늘이 내일 저녁에 온대" }]);
    // A row that stays as it is has nothing to tick.
    expect(boxes).toHaveLength(2);
    expect(region).toHaveTextContent("88 김하늘1조");
    expect(region).toHaveTextContent("은혜관 203호 그대로");

    fireEvent.click(boxes[0]);
    fireEvent.click(within(region).getByRole("button", { name: "고치기" }));
    expect(await within(region).findByText("김하늘 님의 차량을 바꿨어요.", {}, WAIT)).toBeInTheDocument();
    expect(applied).toEqual([{ changes: [ride] }]);
    expect(input()).toHaveValue("");
    expect(within(region).getByRole("link", { name: "차량 공개" })).toHaveAttribute("href", `/events/${EVENT}/rides`);
    expect(within(region).queryByRole("link", { name: "숙소 공개" })).not.toBeInTheDocument();

    fireEvent.click(within(region).getByRole("button", { name: "되돌리기" }));
    expect(await within(region).findByText("되돌렸어요.", {}, WAIT)).toBeInTheDocument();
    expect(applied[1]).toEqual({ changes: [{ type: "RIDE", back: 1 }] });
    expect(within(region).queryByRole("button", { name: "되돌리기" })).not.toBeInTheDocument();
  });

  it("asks which one with chips and sends the chosen one's body as it came", async () => {
    const next = { text: "하늘이 3호차", picks: [{ word: "하늘", participantId: "p2" }], wants: null };
    const then = { text: null, picks: null, wants: [{ participantId: "p2" }] };
    answers(
      { question: { text: "누구인가요?", choices: [{ label: "88 김하늘 · 1조", next: { text: "x" } }, { label: "91 최하늘 · 4조", next }] } },
      { question: { text: "어느 쪽 차량인가요?", choices: [{ label: "갈 때", next: then }] } },
      { people: [person({ name: "최하늘", rows: [row({ after: "3호차", changes: [{}] })] })] },
    );
    const region = await open();
    send("하늘이 3호차");
    fireEvent.click(await within(region).findByRole("button", { name: "91 최하늘 · 4조" }, WAIT));
    fireEvent.click(await within(region).findByRole("button", { name: "갈 때" }, WAIT));
    expect(await within(region).findByRole("button", { name: "고치기" }, WAIT)).toBeEnabled();
    expect(bodies).toEqual([{ text: "하늘이 3호차" }, next, then]);
  });

  it("keeps a full vehicle out and applies the rest", async () => {
    const room = { type: "ROOM" };
    answers({
      message: "‘철수’는 명단에서 찾지 못했어요.",
      people: [
        person({
          rows: [
            row({ after: "3호차", blocked: "정원 12명이 다 찼어요." }),
            row({ kind: "ROOM", label: "방", before: "은혜관 203호", after: "은혜관 205호", warning: "여 방이에요.", changes: [room] }),
          ],
        }),
      ],
    });
    const region = await open();
    send("하늘이랑 철수 3호차, 205호");
    const [ride, place] = await within(region).findAllByRole("checkbox", {}, WAIT);
    expect(ride).toBeDisabled();
    expect(ride).not.toBeChecked();
    expect(place).toBeChecked();
    expect(region).toHaveTextContent("정원 12명이 다 찼어요.");
    expect(region).toHaveTextContent("여 방이에요.");
    expect(region).toHaveTextContent("‘철수’는 명단에서 찾지 못했어요.");
    fireEvent.click(within(region).getByRole("button", { name: "고치기" }));
    expect(await within(region).findByText("김하늘 님의 방을 바꿨어요.", {}, WAIT)).toBeInTheDocument();
    expect(applied).toEqual([{ changes: [room] }]);
  });

  it("cancels one person's application and still fixes the other's", async () => {
    const withdrawn: string[] = [];
    answers({
      people: [
        person({ withdraw: true, note: "1조, 1호차에서도 빠져요.", rows: [row({ kind: "ATTENDANCE", label: "신청", before: "전체 참석", after: "취소" })] }),
        person({ participantId: "p2", applicationId: "a2", name: "이서연", rows: [row({ after: "2호차", changes: [{}] })] }),
      ],
    });
    server.use(
      http.post(`/api/v1/operator/events/${EVENT}/applications/:id/withdraw`, ({ params }) => {
        withdrawn.push(String(params.id));
        return HttpResponse.json({ result: "WITHDRAWN", withdrawal: null, removedGroup: null });
      }),
    );
    const region = await open();
    send("하늘이 못 온대 서연이는 2호차");
    expect(await within(region).findByText("1조, 1호차에서도 빠져요.", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(within(region).getByRole("button", { name: "신청 취소" }));
    expect(await within(region).findByText(/^김하늘 님의 신청을 취소했어요\./, {}, WAIT)).toBeInTheDocument();
    expect(withdrawn).toEqual(["a1"]);
    expect(within(region).queryByRole("button", { name: "신청 취소" })).not.toBeInTheDocument();
    fireEvent.click(within(region).getByRole("button", { name: "고치기" }));
    expect(await within(region).findByText("이서연 님의 차량을 바꿨어요.", {}, WAIT)).toBeInTheDocument();
  });

  it("says in one sentence what was not read, and offers nothing to press when nothing changes", async () => {
    answers({ message: "명단에서 이름을 찾지 못했어요." }, { people: [person({ rows: [row({}), row({ kind: "ATTENDANCE", before: "전체 참석", blocked: "신청서에 부분 참석이 없어요." })] })] });
    const region = await open();
    send("철수 3호차");
    expect(await within(region).findByText("명단에서 이름을 찾지 못했어요.", {}, WAIT)).toBeInTheDocument();
    send("하늘이 1호차");
    expect(await within(region).findByRole("button", { name: "닫기" }, WAIT)).toBeInTheDocument();
    expect(within(region).queryByRole("button", { name: "고치기" })).not.toBeInTheDocument();
    fireEvent.click(within(region).getByRole("button", { name: "닫기" }));
    expect(region).not.toHaveTextContent("1호차 그대로");
  });

  it.each([
    [429, "AI_CREDITS_EXHAUSTED", "이번 달 AI 크레딧을 다 썼어요."],
    [429, "AI_DAILY_LIMIT", "오늘은 더 보낼 수 없어요."],
    [502, "AI_FAILED", "읽지 못했어요. 다시 보내 주세요."],
  ])("tells a refused line (%s %s) and keeps it in the box", async (status, code, message) => {
    answers();
    server.use(http.post(BASE, () => problem(status, code)));
    const region = await open();
    send("하늘이 3호차");
    expect(await within(region).findByRole("alert", {}, WAIT)).toHaveTextContent(message);
    expect(input()).toHaveValue("하늘이 3호차");
  });

  it.each([
    [{ reason: "OVER_CAPACITY" }, "CONFLICT", "그사이 정원이 찼어요. 다시 보내 주세요."],
    [{}, "CONCURRENT_MODIFICATION", "그사이 바뀐 내용이 있어요. 다시 보내 주세요."],
  ])("saves nothing and says why when it changed meanwhile (%o)", async (extra, code, message) => {
    answers({ people: [person({ rows: [row({ after: "3호차", changes: [{}] })] })] });
    server.use(http.post(`${BASE}/apply`, () => problem(409, code, extra)));
    const region = await open();
    send("하늘이 3호차");
    fireEvent.click(await within(region).findByRole("button", { name: "고치기" }, WAIT));
    expect(await within(region).findByRole("alert", {}, WAIT)).toHaveTextContent(message);
    expect(region).not.toHaveTextContent("바꿨어요");
  });
});

describe("참가자 빠른 수정 on the event home", () => {
  afterEach(() => vi.useRealTimers());

  const home = () =>
    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}`]}>
        <App />
      </MemoryRouter>,
    );

  it("is not there when the server says no", async () => {
    await login({ userId: OWNER });
    // Nobody applied yet: nothing to fix.
    home();
    await screen.findByRole("region", { name: "지금 할 일" }, WAIT);
    expect(screen.queryByRole("region", { name: "참가자 빠른 수정" })).not.toBeInTheDocument();
  });

  it("changes attendance, the vehicle and the board in one go and back again", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-22T07:20:00Z") });
    await login({ userId: OWNER });
    const { formId } = seedDemoRoster(12, EVENT);
    const setup = { ...eventFormDetail(EVENT)!.setup, attendance: { partial: true, worshipOnly: false, mode: "RANGE" }, generatedFor: undefined };
    const saved = applySetup(EVENT, formId, OWNER, setup);
    if ("code" in saved) throw new Error(saved.code);
    setLifecycle(EVENT, "ACTIVE", 2);
    const target = roomBoardPeople(EVENT).find((person) => submittedApplicationIdOf(EVENT, person.participantId))!;
    const created = createRide(EVENT, OWNER, { leg: "OUTBOUND", kind: "VEHICLE", name: "1호차", capacity: 12 });
    if (!("ride" in created)) throw new Error(created.code);
    const bus = created.ride;
    assignRides(EVENT, OWNER, { leg: "OUTBOUND", kind: "VEHICLE", changes: [{ participantId: target.participantId, fromRideId: null, toRideId: bus.rideId }] });
    const url = new URL("http://mock/?leg=OUTBOUND&kind=VEHICLE");
    const board = () => readRideBoard(EVENT, OWNER, url) as Exclude<ReturnType<typeof readRideBoard>, { status: number }>;
    publishRides(EVENT, OWNER, { expectedBoardVersion: board().boardVersion, confirmUnassigned: true });
    const [room] = seedRooms(EVENT, 1);
    placeAsOtherOperator(EVENT, target.participantId, room);
    const rideOf = () => board().participants.find((item) => item.participantId === target.participantId)?.rideId;
    const answersOf = () => JSON.stringify(submittedApplication(EVENT, submittedApplicationIdOf(EVENT, target.participantId)!)?.answers.map(({ fieldId, value }) => [fieldId, value]));
    const before = answersOf();

    home();
    const region = await card();
    send(`${target.name} 내일 저녁에 온대`);
    fireEvent.click(await within(region).findByRole("button", { name: "고치기" }, WAIT));
    expect(await within(region).findByText(`${target.name} 님의 참석과 차량을 바꿨어요.`, {}, WAIT)).toBeInTheDocument();
    expect(rideOf()).toBeNull();
    expect(roomOf(EVENT, target.participantId)).toBe(room);
    expect(answersOf()).not.toBe(before);
    expect(within(region).getByRole("link", { name: "차량 공개" })).toBeInTheDocument();

    fireEvent.click(within(region).getByRole("button", { name: "되돌리기" }));
    await waitFor(() => expect(rideOf()).toBe(bus.rideId), WAIT);
    expect(answersOf()).toBe(before);
  });
});
