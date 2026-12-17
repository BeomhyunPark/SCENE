import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { checkInCodeFor, checkInLogsOf, seedCheckIn, seededParticipants, withdrawParticipant } from "../mocks/checkInStore";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { publish, readBoard, seedAssignment } from "../mocks/groupStore";
import { DAY_REACHED, setEventType, setLifecycle, setStartDate } from "../mocks/operatorStore";
import { server } from "../mocks/server";
import { revokePermissions } from "../mocks/taskStore";

/** The camera is replaced: tests push decoded values through `read`, as the decoder would. */
const camera = vi.hoisted(() => ({ read: (() => {}) as (code: string) => void }));

vi.mock("./qrCamera", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./qrCamera")>();
  return {
    ...actual,
    startQrCamera: async (_video: HTMLVideoElement, onCode: (code: string) => void) => {
      camera.read = onCode;
      return { stop: () => {} };
    },
  };
});

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };
const FAMILY = "SCENE-CF1.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

function participant(name: string) {
  return seededParticipants().find((item) => item.name === name)!;
}

async function openField(userIndex = 2) {
  setLifecycle(EVENT, "ACTIVE", 2);
  setStartDate(EVENT, DAY_REACHED);
  await login({ userId: localUsers[userIndex].userId });
  return render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/field`]}>
      <App />
    </MemoryRouter>,
  );
}

async function openScanner(): Promise<HTMLElement> {
  const open = await screen.findByRole("button", { name: "QR 스캔" }, WAIT);
  await waitFor(() => expect(open).toBeEnabled(), WAIT);
  fireEvent.click(open);
  return screen.findByRole("region", { name: "QR 스캔" }, WAIT);
}

/** Every POST with its path and body, in order. */
function posts(): { path: string; body: Record<string, unknown> }[] {
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  server.events.on("request:start", ({ request }) => {
    const path = new URL(request.url).pathname;
    if (request.method !== "POST" || !path.startsWith("/api/v1/operator/events/")) return;
    void request
      .clone()
      .json()
      .then((body: Record<string, unknown>) => sent.push({ path, body }))
      .catch(() => sent.push({ path, body: {} }));
  });
  return sent;
}

function person(name: string, cohort: string | null) {
  return { participantId: participant(name).participantId, name, cohort };
}

const CHECK_IN = {
  checkInId: "c-1",
  participantId: "p",
  status: "CHECKED_IN",
  method: "QR",
  checkedInAt: "2027-07-20T00:12:00Z",
  checkedInByUserId: null,
  checkedInByDisplayName: "교사",
  cancelledAt: null,
  cancelledByUserId: null,
  cancelledByDisplayName: null,
  cancelReason: null,
};

const DEPARTURE = {
  departureId: "d-1",
  participantId: "p",
  status: "DEPARTED",
  method: "QR",
  departedAt: "2027-07-20T07:00:00Z",
  departedByUserId: null,
  departedByDisplayName: "교사",
  cancelledAt: null,
  cancelledByUserId: null,
  cancelledByDisplayName: null,
  cancelReason: null,
  pickedUpBy: "엄마",
};

async function rosterRow(name: string, list = "체크인 명단"): Promise<HTMLElement> {
  let found: HTMLElement | undefined;
  await waitFor(() => {
    found = within(screen.getByRole("list", { name: list }))
      .getAllByRole("listitem")
      .find((row) => within(row).queryByText(name, { selector: ".event-field__name" }));
    expect(found).toBeDefined();
  }, WAIT);
  return found!;
}

afterEach(() => {
  server.events.removeAllListeners();
});

describe("family QR at the desk (DEC-135)", () => {
  it("checks the whole family in with one read, names each child and waits for 다음 스캔", async () => {
    const sent = posts();
    server.use(
      http.post("/api/v1/operator/events/:eventId/check-ins/batch", () =>
        HttpResponse.json({
          items: [
            { result: "CHECKED_IN", participant: person("김하늘", "94"), checkIn: CHECK_IN, room: { name: "301호", locationNote: null }, lodging: "LODGING" },
            { result: "ALREADY_CHECKED_IN", participant: person("김하람", "95"), checkIn: CHECK_IN, room: null, lodging: "UNKNOWN" },
            { result: "APPLICATION_NOT_SUBMITTED", participant: person("정민호", null), checkIn: null, room: null, lodging: "UNKNOWN" },
          ],
        }),
      ),
    );
    await openField();
    const region = await openScanner();
    await within(region).findByText("참가자의 체크인 QR을 네모 안에 맞춰 주세요.", {}, WAIT);
    act(() => camera.read(FAMILY));

    await within(region).findByText("체크인됨 2명", {}, WAIT);
    const family = within(region).getByRole("list", { name: "가족" });
    expect(within(family).getByText("94 김하늘")).toBeInTheDocument();
    expect(within(family).getByText("방 301호", { exact: false })).toBeInTheDocument();
    expect(within(family).getByText("이미 체크인됨")).toBeInTheDocument();
    expect(within(family).getByText("신청 취소")).toBeInTheDocument();
    await waitFor(() => expect(sent.find((post) => post.path.endsWith("/check-ins/batch"))?.body).toEqual({ mode: "QR", code: FAMILY }), WAIT);
    // The one-person route is never asked for a family value.
    expect(sent.some((post) => post.path.endsWith("/check-ins"))).toBe(false);
    // A family result stays for the names to be matched.
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(within(region).getByText("체크인됨 2명")).toBeInTheDocument();
    fireEvent.click(within(region).getByRole("button", { name: "다음 스캔" }));
    expect(within(region).queryByText("체크인됨 2명")).not.toBeInTheDocument();
  });

  it("records the family's departure with the one 데려간 사람 typed above the camera", async () => {
    setEventType(EVENT, "BIBLE_SCHOOL");
    const sent = posts();
    server.use(
      http.post("/api/v1/operator/events/:eventId/departures/batch", () =>
        HttpResponse.json({
          items: [
            { result: "DEPARTED", participant: person("김하늘", "94"), departure: DEPARTURE },
            { result: "NOT_CHECKED_IN", participant: person("김하람", "95"), departure: null },
          ],
        }),
      ),
    );
    await openField();
    fireEvent.click(await screen.findByRole("button", { name: "귀가" }, WAIT));
    const region = await openScanner();
    const input = within(region).getByLabelText("데려간 사람");
    fireEvent.click(within(region).getByRole("button", { name: "엄마" }));
    act(() => camera.read(FAMILY));

    await within(region).findByText("귀가 기록됨 1명", {}, WAIT);
    const family = within(region).getByRole("list", { name: "가족" });
    // 데려간 사람 is on the line of the person it was recorded for, not once on top for everyone.
    expect(within(family).getByText("데려간 사람 엄마")).toBeInTheDocument();
    expect(within(family).getAllByText(/데려간 사람/)).toHaveLength(1);
    expect(within(family).getByText("도착 전")).toBeInTheDocument();
    await waitFor(
      () => expect(sent.find((post) => post.path.endsWith("/departures/batch"))?.body).toEqual({ mode: "QR", code: FAMILY, pickedUpBy: "엄마" }),
      WAIT,
    );
    expect(input).toHaveValue("");
  });

  it("says nobody could be recorded when the family has no one to check in", async () => {
    server.use(http.post("/api/v1/operator/events/:eventId/check-ins/batch", () => HttpResponse.json({ items: [] })));
    await openField();
    const region = await openScanner();
    await within(region).findByText("참가자의 체크인 QR을 네모 안에 맞춰 주세요.", {}, WAIT);
    act(() => camera.read(FAMILY));
    expect(await within(region).findByText("체크인할 사람이 없어요", {}, WAIT)).toBeInTheDocument();
  });

  it("leaves one person's QR exactly as before", async () => {
    const sent = posts();
    await openField();
    const region = await openScanner();
    await within(region).findByText("참가자의 체크인 QR을 네모 안에 맞춰 주세요.", {}, WAIT);
    act(() => camera.read(checkInCodeFor(EVENT, participant("김하늘").participantId)));
    await within(region).findByText("체크인됨", {}, WAIT);
    await waitFor(() => expect(sent.map((post) => post.path)).toEqual([`/api/v1/operator/events/${EVENT}/check-ins`]), WAIT);
  });
});

describe("several people from the roster (DEC-135)", () => {
  it("picks people and records their arrival in one request, then says the counts only", async () => {
    const sent = posts();
    await openField();
    const select = await screen.findByRole("button", { name: "선택" }, WAIT);
    fireEvent.click(select);
    expect(select).toHaveAttribute("aria-pressed", "true");
    const bar = screen.getByRole("group", { name: "여러 명 기록" });
    expect(within(bar).getByRole("button", { name: "0명 도착" })).toBeDisabled();

    // The name is a check box now, not a link, and the row's own button is gone.
    const row = await rosterRow("94 김하늘");
    expect(within(row).queryByRole("button", { name: "94 김하늘 체크인" })).not.toBeInTheDocument();
    fireEvent.click(within(row).getByRole("checkbox"));
    fireEvent.click(within(await rosterRow("95 김하람")).getByRole("checkbox"));
    fireEvent.click(within(await rosterRow("정민호")).getByRole("checkbox"));
    // Withdrawn after the roster was read: that person is a result, the others are recorded.
    withdrawParticipant(EVENT, participant("정민호").participantId);
    fireEvent.click(within(bar).getByRole("button", { name: "3명 도착" }));

    expect(await screen.findByText("도착 2 · 신청 취소 1", {}, WAIT)).toBeInTheDocument();
    const batch = sent.find((post) => post.path.endsWith("/check-ins/batch"));
    expect(batch?.body).toEqual({
      mode: "MANUAL",
      participantIds: [participant("김하늘").participantId, participant("김하람").participantId, participant("정민호").participantId],
    });
    expect(checkInLogsOf(EVENT).filter((log) => log.action === "CHECKED_IN")).toHaveLength(2);
    expect(screen.queryByRole("group", { name: "여러 명 기록" })).not.toBeInTheDocument();
    expect(select).toHaveAttribute("aria-pressed", "false");
    await within(await rosterRow("94 김하늘")).findByText("도착", {}, WAIT);
  });

  it("picks everyone shown with 모두 and leaves arrived people out", async () => {
    seedCheckIn(EVENT, participant("박서준").participantId);
    await openField();
    fireEvent.click(await screen.findByRole("button", { name: "선택" }, WAIT));
    const arrived = await rosterRow("96 박서준");
    expect(within(arrived).getByRole("checkbox")).toBeDisabled();
    const bar = screen.getByRole("group", { name: "여러 명 기록" });
    fireEvent.click(within(bar).getByRole("button", { name: "모두" }));
    expect(within(bar).getByText("7명")).toBeInTheDocument();
    fireEvent.click(within(bar).getByRole("button", { name: "모두" }));
    expect(within(bar).getByText("0명")).toBeInTheDocument();
    fireEvent.click(within(bar).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "94 김하늘 체크인" }, WAIT)).toBeInTheDocument();
  });

  it("records a 조's departure with one 데려간 사람 on a 성경학교", async () => {
    setEventType(EVENT, "BIBLE_SCHOOL");
    const two = { groupId: "00000000-0000-4000-8000-00000000a002", name: "2조" };
    for (const name of ["김하늘", "김하람", "박서준"]) {
      seedAssignment(EVENT, participant(name).participantId, { ...two, leader: name === "김하늘" });
      seedCheckIn(EVENT, participant(name).participantId);
    }
    const board = readBoard(EVENT, localUsers[0].userId) as { boardVersion: number };
    publish(EVENT, localUsers[0].userId, { expectedBoardVersion: board.boardVersion, confirmUnassigned: true });
    const sent = posts();
    await openField();
    fireEvent.click(await screen.findByRole("button", { name: "귀가" }, WAIT));
    fireEvent.click(screen.getByRole("button", { name: "조별 명단" }));
    fireEvent.click(await screen.findByRole("button", { name: "선택" }, WAIT));
    const groups = await screen.findByRole("list", { name: "조별 체크인 현황" }, WAIT);
    const card = within(groups)
      .getAllByRole("listitem")
      .find((item) => item.classList.contains("field-groups__group") && within(item).queryByText("2조"))!;
    fireEvent.click(within(card).getByRole("button", { expanded: false }));
    fireEvent.click(await within(card).findByRole("button", { name: "2조 조 전체 선택" }, WAIT));
    const bar = screen.getByRole("group", { name: "여러 명 기록" });
    const count = 3;
    fireEvent.click(within(bar).getByRole("button", { name: "3명 귀가" }));
    const dialog = await screen.findByRole("dialog", { name: `${count}명 귀가` });
    fireEvent.click(within(dialog).getByRole("button", { name: "할머니" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "귀가 기록" }));

    expect(await screen.findByText(`귀가 ${count}`, {}, WAIT)).toBeInTheDocument();
    const batch = sent.find((post) => post.path.endsWith("/departures/batch"));
    expect(batch?.body).toMatchObject({ mode: "MANUAL", pickedUpBy: "할머니" });
    expect((batch?.body.participantIds as string[]).length).toBe(count);
  });

  it("has no 선택 without CHECKIN_WRITE", async () => {
    revokePermissions(EVENT, localUsers[2].userId, ["CHECKIN_WRITE"]);
    await openField();
    await screen.findByRole("list", { name: "체크인 명단" }, WAIT);
    await screen.findByText(/체크인 권한이 없어/, {}, WAIT);
    expect(screen.queryByRole("button", { name: "선택" })).not.toBeInTheDocument();
  });
});
