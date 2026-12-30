import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { checkInLogsOf } from "../mocks/checkInStore";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { DAY_REACHED, setLifecycle, setStartDate } from "../mocks/operatorStore";
import { server } from "../mocks/server";
import { PRACTICE_VISITORS } from "./fieldPractice";

/** The camera is replaced: tests push decoded values through `read`, as the decoder would. */
const camera = vi.hoisted(() => ({ read: (() => {}) as (code: string) => void }));

vi.mock("./qrCamera", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./qrCamera")>()),
  startQrCamera: async (_video: HTMLVideoElement, onCode: (code: string) => void) => {
    camera.read = onCode;
    return { stop: () => {} };
  },
}));

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };
let writes: string[] = [];

async function open(path = "/field/practice", status: "DRAFT" | "ACTIVE" = "DRAFT") {
  setLifecycle(EVENT, status, 2);
  setStartDate(EVENT, status === "DRAFT" ? "2060-02-25" : DAY_REACHED);
  await login({ userId: localUsers[2].userId });
  writes = [];
  return render(
    <MemoryRouter initialEntries={[`/events/${EVENT}${path}`]}>
      <App />
    </MemoryRouter>,
  );
}

function chip(label: string) {
  return screen.getByRole("button", { name: new RegExp(`^${label} \\d+명$`) });
}

beforeEach(() => {
  server.events.on("request:start", ({ request }) => {
    if (request.method !== "GET" && /check-ins|departures/.test(request.url)) writes.push(request.url);
  });
});

afterEach(() => {
  server.events.removeAllListeners();
});

describe("접수 연습 화면 (DEC-192)", () => {
  it("opens from 현장 운영 before the event and scans without a request", async () => {
    await open("/field");
    fireEvent.click(await screen.findByRole("link", { name: "접수 연습" }, WAIT));
    fireEvent.click(await screen.findByRole("button", { name: "QR 스캔" }, WAIT));
    await screen.findByText("참가자의 체크인 QR을 네모 안에 맞춰 주세요.", {}, WAIT);
    act(() => camera.read(PRACTICE_VISITORS[0].code!));
    const scanner = screen.getByRole("region", { name: "QR 스캔" });
    expect(await within(scanner).findByText("체크인됨", {}, WAIT)).toBeInTheDocument();
    expect(within(scanner).getByText("김하늘")).toBeInTheDocument();
    expect(chip("도착")).toHaveAccessibleName("도착 1명");
    expect(writes).toEqual([]);
    expect(checkInLogsOf(EVENT)).toEqual([]);
  });

  it("says a QR from outside the practice is not one of its own", async () => {
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "QR 스캔" }, WAIT));
    await screen.findByText("참가자의 체크인 QR을 네모 안에 맞춰 주세요.", {}, WAIT);
    act(() => camera.read("SCENE-CI1.someone-real"));
    expect(await screen.findByText("연습용 QR이 아니에요", {}, WAIT)).toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it("finds a person by phone, checks in, cancels and starts over", async () => {
    await open();
    fireEvent.change(await screen.findByLabelText("이름 또는 전화 끝 4자리", {}, WAIT), { target: { value: "3307" } });
    fireEvent.click(await screen.findByRole("button", { name: "이바다 체크인" }));
    expect(await screen.findByText(/이바다 님을 체크인했어요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "이바다 체크인 취소" }));
    fireEvent.click(await screen.findByRole("button", { name: "취소하기" }));
    expect(await screen.findByText(/체크인을 취소했어요\.$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "이바다 체크인" }));
    await waitFor(() => expect(chip("도착")).toHaveAccessibleName("도착 1명"));
    fireEvent.click(screen.getByRole("button", { name: "처음부터" }));
    await waitFor(() => expect(chip("도착")).toHaveAccessibleName("도착 0명"));
    expect(screen.queryByText(/이바다 님을 체크인했어요/)).toBeNull();
    expect(writes).toEqual([]);
  });

  it("shows the visitors one at a time, with a phone that is off", async () => {
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "참가자 QR" }, WAIT));
    expect(screen.getByRole("img", { name: "김하늘 QR" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "다음 사람" }));
    expect(screen.getByText("휴대폰이 꺼졌어요")).toBeInTheDocument();
    for (let i = 2; i < PRACTICE_VISITORS.length; i += 1) fireEvent.click(screen.getByRole("button", { name: "다음 사람" }));
    fireEvent.click(screen.getByRole("button", { name: "처음 사람" }));
    expect(screen.getByRole("img", { name: "김하늘 QR" })).toBeInTheDocument();
  });

  it("gives way to the real desk once the event takes check-ins", async () => {
    await open("/field/practice", "ACTIVE");
    expect(await screen.findByRole("button", { name: "조별 명단" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByText("연습 중")).toBeNull();
    expect(screen.queryByRole("link", { name: "접수 연습" })).toBeNull();
  });
});
