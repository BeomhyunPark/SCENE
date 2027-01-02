import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { setEmergencyContacts } from "../mocks/emergencyContactStore";
import { writeEventDesign } from "../mocks/eventDesignStore";
import { localUsers } from "../mocks/fixtures/seed";
import { publishAsOtherOperator, seedScheduleItem } from "../mocks/scheduleStore";
import { server } from "../mocks/server";
import { posterIdOf, savePoster } from "../mocks/shareCardStore";
import { RETREAT, seedRetreat } from "../test/summarySeed";

vi.mock("./coverArt", () => ({ coverArt: async (_: string, back: string | null) => ({ front: "data:front", back: back ?? "data:soft", darkBack: true }) }));

const print = vi.fn();

beforeEach(async () => {
  vi.stubGlobal("print", print);
  seedRetreat();
  await login({ userId: localUsers[0].userId });
});

afterEach(() => {
  print.mockClear();
  vi.unstubAllGlobals();
});

async function openBooklet() {
  const shown = render(
    <MemoryRouter initialEntries={[`/events/${RETREAT}/print`]}>
      <App />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "책자" }));
  return shown;
}

describe("책자", () => {
  it("공개한 일정, 조 모임의 질문, 비상 연락을 싣고 인쇄한다", async () => {
    seedScheduleItem(RETREAT, { day: 1, startTime: "19:00", title: "개회 예배", place: "대강당" });
    const sharing = seedScheduleItem(RETREAT, { day: 1, startTime: "21:00", title: "조별 나눔", category: "GROUP", description: "1. 오늘 남은 한 문장은?" });
    seedScheduleItem(RETREAT, { day: 1, startTime: "22:00", title: "운영진 점검", audience: "STAFF" });
    publishAsOtherOperator(RETREAT);
    setEmergencyContacts(RETREAT, [{ name: "총괄", phone: "010-0000-0000", address: null }]);
    await openBooklet();

    const day = await screen.findByRole("region", { name: /^2쪽/ });
    expect(within(day).getByText("개회 예배")).toBeInTheDocument();
    expect(within(day).queryByText("운영진 점검")).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "3쪽 조별 나눔" })).getByText("오늘 남은 한 문장은?")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: /비상 연락$/ })).getByText("010-0000-0000")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "조별 나눔 질문 수정하기" })).toHaveAttribute("href", `/events/${RETREAT}/schedule/${sharing}`);

    fireEvent.click(screen.getByRole("checkbox", { name: "나눔 질문" }));
    expect(screen.queryByRole("region", { name: /조별 나눔$/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "인쇄" }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("공개 전에는 표지만 있고, 포스터가 없으면 행사 이름이 표지다", async () => {
    await openBooklet();
    expect(await screen.findByRole("button", { name: "포스터 넣기" })).toBeInTheDocument();
    expect(within(await screen.findByRole("region", { name: "표지" })).getByRole("heading")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "일정표" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "공개 전" })).toHaveAttribute("href", `/events/${RETREAT}/schedule`);
  });

  it("포스터를 표지로 쓴다", async () => {
    savePoster(RETREAT, { poster: "AA==", card: "AA==" });
    await openBooklet();
    const cover = await screen.findByRole("region", { name: "표지" });
    expect(within(cover).getByRole("img")).toHaveAttribute("src", "data:front");
    // 다크 테마가 alt=""인 그림의 색을 뒤집지 않게 한다 (global.css).
    expect(screen.getByRole("region", { name: "뒤표지" }).querySelector("img")).toHaveAttribute("data-photo");
    expect(screen.queryByRole("button", { name: "포스터 넣기" })).not.toBeInTheDocument();
  });

  it("AI 디자인이면 이어 그린 뒤표지를 쓰고, 포스터를 바꾸면 쓰지 않는다", async () => {
    savePoster(RETREAT, { poster: "AA==", card: "AA==" });
    writeEventDesign(RETREAT, "booklet-cover", localUsers[0].userId, { poster: posterIdOf(RETREAT), design: "a.1", back: "data:made" }, 0);
    const first = await openBooklet();
    const back = async () => (await screen.findByRole("region", { name: "뒤표지" })).querySelector("img");
    expect(await back()).toHaveAttribute("src", "data:made");
    first.unmount();
    savePoster(RETREAT, { poster: "AQ==", card: "AQ==" });
    await openBooklet();
    expect(await back()).toHaveAttribute("src", "data:soft");
  });

  it("비상 연락을 불러오지 못하면 빠진 채로 인쇄하지 않는다", async () => {
    server.use(http.get("/api/v1/operator/events/:eventId/emergency-contacts", () => HttpResponse.json({ code: "INTERNAL" }, { status: 500 })));
    await openBooklet();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("불러오지 못했어요."), { timeout: 8000 });
    expect(screen.getByRole("button", { name: "인쇄" })).toBeDisabled();
  }, 12000);
});
