import { fireEvent, render, waitFor, within } from "@testing-library/react";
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
import { problem } from "../mocks/problem";
import { assignRides, createRide, publishRides, readRideBoard } from "../mocks/rideBoardStore";
import { placeAsOtherOperator, roomOf, seedRooms } from "../mocks/roomBoardStore";
import { server } from "../mocks/server";
import { askFor, openAsk } from "../test/askWindow";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };
const ASK = `/api/v1/operator/events/${EVENT}/ask`;
const BASE = `/api/v1/operator/events/${EVENT}/one-line`;

const show = () =>
  render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/schedule`]}>
      <App />
    </MemoryRouter>,
  );

function row(over: Partial<OneLineRow>): OneLineRow {
  return { kind: "RIDE", label: "갈 때 차량", before: "1호차", after: null, blocked: null, warning: null, changes: [], ...over };
}

function person(over: Partial<OneLinePerson>): OneLinePerson {
  return { participantId: "p1", applicationId: "a1", name: "김하늘", cohort: "88", group: "1조", withdraw: false, note: null, rows: [], ...over };
}

const none: OneLinePreview = { message: null, question: null, people: [] };

describe("참가자 빠른 수정 in AI에게 묻기 (DEC-179, DEC-193)", () => {
  let asked: unknown[];
  let bodies: unknown[];
  let applied: { changes: unknown[] }[];
  let kept: { change?: { done?: { text: string } } }[];

  /** A server that reads the ask as `first`, answers each choice with the next preview, and whose apply answers `undo`. */
  function answers(first: Partial<OneLinePreview>, ...rest: Partial<OneLinePreview>[]) {
    server.use(
      http.get(ASK, () => HttpResponse.json({ available: true, mayChange: true, starts: [], turns: [] })),
      http.post(ASK, async ({ request }) => {
        const body = (await request.json()) as { text: string };
        asked.push(body);
        const change = { ...none, ...first };
        return HttpResponse.json({ turnId: "t1", text: body.text, answer: { kind: "CHANGE", change }, outcome: null, askedAt: "2027-01-01T00:00:00Z" });
      }),
      http.put(`${ASK}/t1`, async ({ request }) => {
        kept.push(((await request.json()) as { outcome: (typeof kept)[number] }).outcome);
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(BASE, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ ...none, ...rest.shift() });
      }),
      http.post(`${BASE}/apply`, async ({ request }) => {
        applied.push((await request.json()) as { changes: unknown[] });
        return HttpResponse.json({ undo: [{ type: "RIDE", back: applied.length }], ridesUnpublished: applied.length === 1, roomsUnpublished: false });
      }),
    );
  }

  async function open() {
    await login({ userId: OWNER });
    show();
    return openAsk();
  }

  beforeEach(() => {
    asked = [];
    bodies = [];
    applied = [];
    kept = [];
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
    const panel = await open();
    askFor(panel, "  하늘이 내일 저녁에 온대 ");
    const boxes = await within(panel).findAllByRole("checkbox", {}, WAIT);
    expect(asked).toEqual([{ text: "하늘이 내일 저녁에 온대", sheetOpen: false }]);
    // A row that stays as it is has nothing to tick.
    expect(boxes).toHaveLength(2);
    expect(panel).toHaveTextContent("88 김하늘1조");
    expect(panel).toHaveTextContent("은혜관 203호 그대로");

    fireEvent.click(boxes[0]);
    fireEvent.click(within(panel).getByRole("button", { name: "수정하기" }));
    expect(await within(panel).findByText("김하늘 님의 차량을 바꿨어요.", {}, WAIT)).toBeInTheDocument();
    expect(applied).toEqual([{ changes: [ride] }]);
    expect(within(panel).getByRole("link", { name: "차량 공개" })).toHaveAttribute("href", `/events/${EVENT}/rides`);
    expect(within(panel).queryByRole("link", { name: "숙소 공개" })).not.toBeInTheDocument();
    // What was done stays with the conversation, with the way back.
    await waitFor(() =>
      expect(kept.at(-1)).toEqual({
        change: { preview: null, done: { text: "김하늘 님의 차량을 바꿨어요.", undo: [{ type: "RIDE", back: 1 }], rides: true, rooms: false } },
      }),
    );

    fireEvent.click(within(panel).getByRole("button", { name: "되돌리기" }));
    expect(await within(panel).findByText("되돌렸어요.", {}, WAIT)).toBeInTheDocument();
    expect(applied[1]).toEqual({ changes: [{ type: "RIDE", back: 1 }] });
    expect(within(panel).queryByRole("button", { name: "되돌리기" })).not.toBeInTheDocument();
  });

  it("asks which one with chips and sends the chosen one's body as it came", async () => {
    const next = { text: "하늘이 3호차", picks: [{ word: "하늘", participantId: "p2" }], wants: null };
    const then = { text: null, picks: null, wants: [{ participantId: "p2" }] };
    answers(
      { question: { text: "누구인가요?", choices: [{ label: "88 김하늘 · 1조", next: { text: "x" } }, { label: "91 최하늘 · 4조", next }] } },
      { question: { text: "어느 쪽 차량인가요?", choices: [{ label: "갈 때", next: then }] } },
      { people: [person({ name: "최하늘", rows: [row({ after: "3호차", changes: [{}] })] })] },
    );
    const panel = await open();
    askFor(panel, "하늘이 3호차");
    fireEvent.click(await within(panel).findByRole("button", { name: "91 최하늘 · 4조" }, WAIT));
    fireEvent.click(await within(panel).findByRole("button", { name: "갈 때" }, WAIT));
    expect(await within(panel).findByRole("button", { name: "수정하기" }, WAIT)).toBeEnabled();
    expect(bodies).toEqual([next, then]);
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
    const panel = await open();
    askFor(panel, "하늘이랑 철수 3호차, 205호");
    const [ride, place] = await within(panel).findAllByRole("checkbox", {}, WAIT);
    expect(ride).toBeDisabled();
    expect(ride).not.toBeChecked();
    expect(place).toBeChecked();
    expect(panel).toHaveTextContent("정원 12명이 다 찼어요.");
    expect(panel).toHaveTextContent("여 방이에요.");
    expect(panel).toHaveTextContent("‘철수’는 명단에서 찾지 못했어요.");
    fireEvent.click(within(panel).getByRole("button", { name: "수정하기" }));
    expect(await within(panel).findByText("김하늘 님의 방을 바꿨어요.", {}, WAIT)).toBeInTheDocument();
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
    const panel = await open();
    askFor(panel, "하늘이 못 온대 서연이는 2호차");
    expect(await within(panel).findByText("1조, 1호차에서도 빠져요.", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "신청 취소" }));
    expect(await within(panel).findByText(/^김하늘 님의 신청을 취소했어요\./, {}, WAIT)).toBeInTheDocument();
    expect(withdrawn).toEqual(["a1"]);
    expect(within(panel).queryByRole("button", { name: "신청 취소" })).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "수정하기" }));
    expect(await within(panel).findByText("이서연 님의 차량을 바꿨어요.", {}, WAIT)).toBeInTheDocument();
  });

  it("offers nothing to press when nothing changes, and 취소 leaves everything as it was", async () => {
    answers({ people: [person({ rows: [row({}), row({ kind: "ATTENDANCE", before: "전체 참석", blocked: "신청서에 부분 참석이 없어요." })] })] });
    const panel = await open();
    askFor(panel, "하늘이 1호차");
    expect(await within(panel).findByText("신청서에 부분 참석이 없어요.", {}, WAIT)).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "수정하기" })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "취소" })).not.toBeInTheDocument();
  });

  it("puts the rows away on 취소", async () => {
    answers({ people: [person({ rows: [row({ after: "3호차", changes: [{}] })] })] });
    const panel = await open();
    askFor(panel, "하늘이 3호차");
    fireEvent.click(await within(panel).findByRole("button", { name: "취소" }, WAIT));
    expect(await within(panel).findByText("취소했어요.", {}, WAIT)).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "수정하기" })).not.toBeInTheDocument();
    expect(applied).toEqual([]);
  });

  it.each([
    [{ reason: "OVER_CAPACITY" }, "CONFLICT", "그사이 정원이 찼어요. 다시 보내 주세요."],
    [{}, "CONCURRENT_MODIFICATION", "그사이 바뀐 내용이 있어요. 다시 보내 주세요."],
  ])("saves nothing and says why when it changed meanwhile (%o)", async (extra, code, message) => {
    answers({ people: [person({ rows: [row({ after: "3호차", changes: [{}] })] })] });
    server.use(http.post(`${BASE}/apply`, () => problem(409, code, extra)));
    const panel = await open();
    askFor(panel, "하늘이 3호차");
    fireEvent.click(await within(panel).findByRole("button", { name: "수정하기" }, WAIT));
    expect(await within(panel).findByRole("alert", {}, WAIT)).toHaveTextContent(message);
    expect(panel).not.toHaveTextContent("바꿨어요");
  });
});

describe("참가자 빠른 수정 on the event", () => {
  afterEach(() => vi.useRealTimers());

  it("changes attendance, the vehicle and the board in one go and back again", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-22T07:20:00Z") });
    await login({ userId: OWNER });
    const { formId } = seedDemoRoster(12, EVENT);
    const setup = { ...eventFormDetail(EVENT)!.setup, attendance: { partial: true, worshipOnly: false, mode: "RANGE" }, generatedFor: undefined };
    const saved = applySetup(EVENT, formId, OWNER, setup);
    if ("code" in saved) throw new Error(saved.code);
    setLifecycle(EVENT, "ACTIVE", 2);
    const target = roomBoardPeople(EVENT).find((item) => submittedApplicationIdOf(EVENT, item.participantId))!;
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

    show();
    const panel = await openAsk();
    askFor(panel, `${target.name} 내일 저녁에 온대`);
    fireEvent.click(await within(panel).findByRole("button", { name: "수정하기" }, WAIT));
    expect(await within(panel).findByText(`${target.name} 님의 참석과 차량을 바꿨어요.`, {}, WAIT)).toBeInTheDocument();
    expect(rideOf()).toBeNull();
    expect(roomOf(EVENT, target.participantId)).toBe(room);
    expect(answersOf()).not.toBe(before);
    expect(within(panel).getByRole("link", { name: "차량 공개" })).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "되돌리기" }));
    await waitFor(() => expect(rideOf()).toBe(bus.rideId), WAIT);
    expect(answersOf()).toBe(before);
  });
});
