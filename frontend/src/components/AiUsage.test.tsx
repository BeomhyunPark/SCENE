import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localUsers } from "../mocks/fixtures/seed";
import { problem } from "../mocks/problem";
import { server } from "../mocks/server";

function open(state?: unknown) {
  render(
    <MemoryRouter initialEntries={[{ pathname: "/ai-usage", state }]}>
      <App />
    </MemoryRouter>,
  );
}

const row = (seq: number, createdAt: string, extra = {}) => ({
  seq,
  createdAt,
  feature: "NOTICE_POLISH",
  credits: 4,
  eventName: "성탄 발표회",
  userName: "이도윤",
  ...extra,
});

describe("AI 사용 내역 (DEC-164)", () => {
  it("shows the organization owner everyone's calls with event, name and credits", async () => {
    await login({ userId: localUsers[0].userId });
    open();
    const first = (await screen.findAllByText("할 일 추천"))[0].closest("li")!;
    expect(first).toHaveTextContent("2027년 청년부 겨울수련회");
    expect(first).toHaveTextContent("김하늘");
    expect(first).toHaveTextContent("18크레딧");
    expect(screen.getAllByText(/이도윤/)).toHaveLength(1);
    expect(screen.getByText("무료")).toBeInTheDocument();
    expect(screen.getByText("2,340")).toBeInTheDocument();
  });

  it("shows anyone else only their own calls, without a name", async () => {
    await login({ userId: localUsers[1].userId });
    open();
    expect(await screen.findByText("일정표 만들기")).toBeInTheDocument();
    expect(screen.queryByText("할 일 추천")).toBeNull();
    expect(screen.queryByText(/박서연/)).toBeNull();
  });

  it("groups by the Korean day, reads the next page and goes without an event or name", async () => {
    server.use(
      http.get("/api/v1/operator/ai-usage", ({ request }) =>
        new URL(request.url).searchParams.get("before") === "8"
          ? HttpResponse.json({ items: [row(7, "2020-12-24T14:59:00Z", { eventName: null, userName: null })], balance: null, nextBefore: null })
          : HttpResponse.json({
              // 00:10 and 23:59 in Seoul: two different days.
              items: [row(9, "2020-12-24T15:10:00Z"), row(8, "2020-12-24T15:00:00Z")],
              balance: null,
              nextBefore: 8,
            }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    open();
    const day = await screen.findByRole("region", { name: "2020년 12월 25일" });
    expect(within(day).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "더 보기" }));
    const before = await screen.findByRole("region", { name: "2020년 12월 24일" });
    expect(within(before).getByRole("listitem")).toHaveTextContent("공지 다듬기오후 11:594크레딧");
    expect(screen.queryByRole("button", { name: "더 보기" })).toBeNull();
    expect(screen.queryByText(/남음/)).toBeNull();
  });

  it("says when there is nothing yet, and offers a retry on failure", async () => {
    let fail = true;
    server.use(
      http.get("/api/v1/operator/ai-usage", () =>
        fail ? problem(404, "RESOURCE_NOT_FOUND") : HttpResponse.json({ items: [], balance: null, nextBefore: null }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    open();
    const retry = await screen.findByRole("button", { name: "다시 시도" });
    fail = false;
    fireEvent.click(retry);
    expect(await screen.findByText("아직 사용 내역이 없어요.")).toBeInTheDocument();
  });

  it("goes back to the screen it was opened from, and only inside the app", async () => {
    await login({ userId: localUsers[0].userId });
    open({ from: "/organization?tab=1" });
    expect(await screen.findByRole("link", { name: "이전 화면" })).toHaveAttribute("href", "/organization?tab=1");
  });

  it("goes back to the event list without a usable address", async () => {
    await login({ userId: localUsers[0].userId });
    open({ from: "//evil.example" });
    expect(await screen.findByRole("link", { name: "이전 화면" })).toHaveAttribute("href", "/events");
  });
});
