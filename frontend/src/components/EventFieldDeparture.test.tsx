import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { checkInCodeFor, seedCheckIn, seededParticipants } from "../mocks/checkInStore";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { DAY_REACHED, setEventType, setLifecycle, setStartDate } from "../mocks/operatorStore";
import { server } from "../mocks/server";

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

function participant(name: string) {
  return seededParticipants().find((item) => item.name === name)!;
}

async function openField() {
  setLifecycle(EVENT, "ACTIVE", 2);
  setStartDate(EVENT, DAY_REACHED);
  await login({ userId: localUsers[2].userId });
  return render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/field`]}>
      <App />
    </MemoryRouter>,
  );
}

async function departureMode() {
  const button = await screen.findByRole("button", { name: "떠남" }, WAIT);
  fireEvent.click(button);
  expect(button).toHaveAttribute("aria-pressed", "true");
}

async function rosterRow(name: string): Promise<HTMLElement> {
  let found: HTMLElement | undefined;
  await waitFor(() => {
    const list = screen.getByRole("list", { name: "체크인 명단" });
    found = within(list)
      .getAllByRole("listitem")
      .find((row) => within(row).queryByText(name, { selector: ".event-field__name" }));
    expect(found).toBeDefined();
  }, WAIT);
  return found!;
}

/** Bodies of the departure records sent, in order. */
function departureBodies(): Record<string, unknown>[] {
  const bodies: Record<string, unknown>[] = [];
  server.events.on("request:start", ({ request }) => {
    if (request.method === "POST" && new URL(request.url).pathname.endsWith("/departures")) {
      void request.clone().json().then((body: Record<string, unknown>) => bodies.push(body));
    }
  });
  return bodies;
}

function departurePosts(): string[] {
  const urls: string[] = [];
  server.events.on("request:start", ({ request }) => {
    if (request.method === "POST") urls.push(new URL(request.url).pathname);
  });
  return urls;
}

beforeEach(() => {
  camera.read = () => {};
});

afterEach(() => {
  server.events.removeAllListeners();
});

describe("field 떠남 (#964)", () => {
  it("lists only arrived people, records a departure from the row and cancels it", async () => {
    seedCheckIn(EVENT, participant("박서준").participantId);
    const posts = departurePosts();
    await openField();
    await departureMode();

    const filters = screen.getByRole("group", { name: "체크인 상태로 보기" });
    await within(filters).findByRole("button", { name: "전체 1명" }, WAIT);
    expect(within(filters).getByRole("button", { name: "떠날 예정 0명" })).toBeInTheDocument();
    expect(within(filters).getByRole("button", { name: "떠남 0명" })).toBeInTheDocument();
    await waitFor(
      () => expect(within(screen.getByRole("list", { name: "체크인 명단" })).getAllByRole("listitem")).toHaveLength(1),
      WAIT,
    );

    const row = await rosterRow("96 박서준");
    fireEvent.click(within(row).getByRole("button", { name: "96 박서준 떠남" }));
    expect(await screen.findByText("96 박서준 님을 떠남으로 기록했어요.", {}, WAIT)).toBeInTheDocument();
    expect(posts.at(-1)).toBe(`/api/v1/operator/events/${EVENT}/departures`);
    const left = await rosterRow("96 박서준");
    await within(left).findByText("떠남", { selector: ".event-field__badge" }, WAIT);
    await within(filters).findByRole("button", { name: "떠남 1명" }, WAIT);

    fireEvent.click(within(left).getByRole("button", { name: "96 박서준 떠남 취소" }));
    const dialog = await screen.findByRole("dialog", { name: "96 박서준 님의 떠남을 취소할까요?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "취소하기" }));
    expect(await screen.findByText("96 박서준 님의 떠남을 취소했어요.", {}, WAIT)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "96 박서준 떠남" }, WAIT)).toBeInTheDocument();
  });

  it("keeps the arrival cancel behind the departure in the 도착 mode", async () => {
    seedCheckIn(EVENT, participant("한지우").participantId);
    await openField();
    await departureMode();
    fireEvent.click(await screen.findByRole("button", { name: "95 한지우 떠남" }, WAIT));
    await screen.findByText("95 한지우 님을 떠남으로 기록했어요.", {}, WAIT);

    fireEvent.click(screen.getByRole("button", { name: "도착" }));
    const row = await rosterRow("95 한지우");
    await within(row).findByText("떠남", { selector: ".event-field__badge" }, WAIT);
    // The button is blocked before any dialog opens (#979).
    const cancel = within(row).getByRole("button", { name: "95 한지우 체크인 취소" });
    expect(cancel).toBeDisabled();
    expect(cancel).toHaveAttribute("title", "떠남을 먼저 취소해 주세요.");
    fireEvent.click(cancel);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "QR 스캔" })).toBeEnabled();
  });

  it("says 떠날 예정 and when, from the server's departure", async () => {
    seedCheckIn(EVENT, participant("김하늘").participantId);
    server.use(
      http.get("/api/v1/operator/events/:eventId/check-in-roster", () => {
        return HttpResponse.json({
          items: [
            {
              participantId: participant("김하늘").participantId,
              applicationId: null,
              name: "김하늘",
              cohort: "94",
              phoneLast4: "1234",
              checkIn: {
                checkInId: "c-1",
                status: "CHECKED_IN",
                method: "QR",
                checkedInAt: "2027-01-22T08:00:00Z",
                checkedInByDisplayName: "Local staff",
              },
              room: null,
              lodging: null,
              arrival: null,
              departure: {
                status: "DUE",
                slot: { slotId: "opt_d1_worship", day: 1, dayLabel: "1월 22일 (금)", label: "집회" },
                departureId: null,
                method: null,
                departedAt: null,
                departedByDisplayName: null,
                pickedUpBy: null,
              },
            },
          ],
          page: { number: 0, size: 50, totalItems: 1, totalPages: 1 },
        });
      }),
    );
    await openField();
    await departureMode();
    const row = await rosterRow("94 김하늘");
    expect(within(row).getByText("떠날 예정", { selector: ".event-field__badge" })).toBeInTheDocument();
    expect(within(row).getByText(/1일차 집회까지/)).toBeInTheDocument();
  });

  it("records a departure by the same QR in the 떠남 mode and says when someone has not arrived", async () => {
    seedCheckIn(EVENT, participant("김하늘").participantId);
    const posts = departurePosts();
    await openField();
    await departureMode();
    const open = await screen.findByRole("button", { name: "QR 스캔" }, WAIT);
    await waitFor(() => expect(open).toBeEnabled(), WAIT);
    fireEvent.click(open);
    const region = await screen.findByRole("region", { name: "QR 스캔" }, WAIT);
    expect(within(region).getByRole("heading", { name: "떠남 QR 스캔" })).toBeInTheDocument();
    await within(region).findByText("참가자의 체크인 QR을 네모 안에 맞춰 주세요.", {}, WAIT);

    act(() => camera.read(checkInCodeFor(EVENT, participant("김하늘").participantId)));
    await within(region).findByText("떠남 기록됨", {}, WAIT);
    expect(within(region).getByText("94 김하늘")).toHaveClass("event-field__scan-name");
    expect(posts).toContain(`/api/v1/operator/events/${EVENT}/departures`);
    expect(posts).not.toContain(`/api/v1/operator/events/${EVENT}/check-ins`);

    fireEvent.click(within(region).getByRole("button", { name: "다음 스캔" }));
    act(() => camera.read(checkInCodeFor(EVENT, participant("박서준").participantId)));
    await within(region).findByText("도착 체크인 전이에요", {}, WAIT);
  });
});

describe("field 데려간 사람 (#1229)", () => {
  it("asks who picked the child up on a 성경학교 and shows it on the row", async () => {
    setEventType(EVENT, "BIBLE_SCHOOL");
    seedCheckIn(EVENT, participant("박서준").participantId);
    const bodies = departureBodies();
    await openField();
    await departureMode();

    const row = await rosterRow("96 박서준");
    fireEvent.click(within(row).getByRole("button", { name: "96 박서준 떠남" }));
    const dialog = await screen.findByRole("dialog", { name: "96 박서준 님 떠남" });
    const input = within(dialog).getByLabelText("데려간 사람");
    expect(input).toHaveFocus();
    // Nothing is sent until the dialog says so.
    expect(bodies).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "할머니" }));
    expect(input).toHaveValue("할머니");
    fireEvent.change(input, { target: { value: "할머니 김영희 " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "떠남 기록" }));

    expect(await screen.findByText("96 박서준 님을 떠남으로 기록했어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(bodies.at(-1)).toMatchObject({ mode: "MANUAL", pickedUpBy: "할머니 김영희" }), WAIT);
    const left = await rosterRow("96 박서준");
    await within(left).findByText(/^떠남 · 할머니 김영희 · /, { selector: ".event-field__record" }, WAIT);
  });

  it("records without a name when the box is left empty, and 돌아가기 sends nothing", async () => {
    setEventType(EVENT, "CAMP");
    seedCheckIn(EVENT, participant("한지우").participantId);
    const bodies = departureBodies();
    await openField();
    await departureMode();

    fireEvent.click(await screen.findByRole("button", { name: "95 한지우 떠남" }, WAIT));
    let dialog = await screen.findByRole("dialog", { name: "95 한지우 님 떠남" });
    fireEvent.click(within(dialog).getByRole("button", { name: "돌아가기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "95 한지우 떠남" }));
    dialog = await screen.findByRole("dialog", { name: "95 한지우 님 떠남" });
    fireEvent.keyDown(within(dialog).getByLabelText("데려간 사람"), { key: "Enter" });
    await screen.findByText("95 한지우 님을 떠남으로 기록했어요.", {}, WAIT);
    await waitFor(() => expect(bodies).toHaveLength(1), WAIT);
    expect(bodies[0]).not.toHaveProperty("pickedUpBy");
    const left = await rosterRow("95 한지우");
    await within(left).findByText(/^떠남 \d/, { selector: ".event-field__record" }, WAIT);
  });

  it("does not ask on other event types", async () => {
    setEventType(EVENT, "RETREAT");
    seedCheckIn(EVENT, participant("박서준").participantId);
    await openField();
    await departureMode();
    fireEvent.click(await screen.findByRole("button", { name: "96 박서준 떠남" }, WAIT));
    await screen.findByText("96 박서준 님을 떠남으로 기록했어요.", {}, WAIT);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("데려간 사람")).not.toBeInTheDocument();
  });

  it("sends the name typed in the 떠남 QR scan with the next read and then clears it", async () => {
    setEventType(EVENT, "BIBLE_SCHOOL");
    seedCheckIn(EVENT, participant("김하늘").participantId);
    const bodies = departureBodies();
    await openField();
    await departureMode();
    const open = await screen.findByRole("button", { name: "QR 스캔" }, WAIT);
    await waitFor(() => expect(open).toBeEnabled(), WAIT);
    fireEvent.click(open);
    const region = await screen.findByRole("region", { name: "QR 스캔" }, WAIT);
    const input = within(region).getByLabelText("데려간 사람");
    fireEvent.click(within(region).getByRole("button", { name: "엄마" }));
    expect(input).toHaveValue("엄마");

    act(() => camera.read(checkInCodeFor(EVENT, participant("김하늘").participantId)));
    await within(region).findByText("떠남 기록됨", {}, WAIT);
    expect(within(region).getByText("엄마", { selector: ".event-field__scan-group" })).toBeInTheDocument();
    await waitFor(() => expect(bodies.at(-1)).toMatchObject({ mode: "QR", pickedUpBy: "엄마" }), WAIT);
    expect(input).toHaveValue("");
  });
});
