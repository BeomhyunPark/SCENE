import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { WatchAccessRow } from "../api/watch";
import { server } from "../mocks/server";
import { WatchAccessLog } from "./WatchAccessLog";

function row(kind: string, at: string, more: Partial<WatchAccessRow> = {}): WatchAccessRow {
  return { at, kind, name: "박*영", spaceName: null, eventName: null, reason: null, count: null, ip: "203.0.113.5", ...more };
}

function show(rows: WatchAccessRow[]) {
  let calls = 0;
  server.use(
    http.get("/api/v1/operator/watch/access", ({ request }) => {
      calls += 1;
      return request.headers.get("X-Watch-Key") === "secret" ? HttpResponse.json({ rows, more: false }) : new HttpResponse(null, { status: 404 });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WatchAccessLog watchKey="secret" />
    </QueryClientProvider>,
  );
  return () => calls;
}

describe("접속 기록 (#1396)", () => {
  it("loads only when opened, and narrows to failures or data views", async () => {
    const calls = show([
      row("APPLICATIONS_EXPORTED", "2026-12-24T03:00:00Z", { spaceName: "사랑교회", eventName: "겨울 행사", count: 42 }),
      row("SIGN_IN_FAILED", "2026-12-24T02:30:00Z", { name: null, reason: "GOOGLE_ERROR", ip: "198.51.100.8" }),
      row("SIGN_IN", "2026-12-23T02:00:00Z"),
    ]);
    expect(calls()).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "접속 기록" }));

    const list = await screen.findByRole("list");
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "12월 24일 (목)12:00명단 내려받기 박*영 사랑교회 · 겨울 행사 · 42명203.0.113.5",
      "11:30로그인 실패 (Google 오류)198.51.100.8",
      "12월 23일 (수)11:00로그인 박*영203.0.113.5",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "로그인 실패 1" }));
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "연락처·내려받기 1" }));
    expect(screen.getByText("명단 내려받기")).toBeInTheDocument();
  });
});
