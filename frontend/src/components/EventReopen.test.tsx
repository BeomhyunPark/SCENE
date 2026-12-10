import { fireEvent, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { server } from "../mocks/server";

const EVENT = localEvent.eventId;
const SECRET = "hidden-server-detail";

function eventBody(status: string, version: number) {
  return {
    eventId: EVENT,
    name: "Local event",
    lifecycleStatus: status,
    lifecycleVersion: version,
    startDate: null,
    endDate: null,
    place: null,
    eventType: null,
  };
}

function problemResponse(status: number, code: string) {
  return HttpResponse.json(
    { type: `urn:scene:problem:${code}`, title: code, status, detail: SECRET, code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

async function openApp(path: string, state?: unknown) {
  await login({ userId: localUsers[0].userId });
  return render(
    <MemoryRouter initialEntries={[state === undefined ? path : { pathname: path, state }]}>
      <App />
    </MemoryRouter>,
  );
}

describe("event reopen", () => {
  it("offers reopen on an ended event's settings and sends the reason", async () => {
    let status = "ENDED";
    let version = 5;
    const posted: unknown[] = [];
    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody(status, version))),
      http.post("/api/v1/operator/events/:eventId/reopen", async ({ request }) => {
        posted.push(await request.json());
        status = "ACTIVE";
        version += 1;
        return HttpResponse.json({
          outcome: "TRANSITIONED",
          lifecycleStatus: "ACTIVE",
          lifecycleVersion: version,
          actedAs: "EVENT_OWNER",
        });
      }),
    );
    await openApp(`/events/${EVENT}/settings`);
    fireEvent.click(await screen.findByRole("button", { name: "행사 다시 열기" }, { timeout: 4000 }));
    expect(await screen.findByRole("heading", { name: "행사를 다시 열까요?" })).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "행사 다시 열기" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "다시 여는 이유" }), { target: { value: "  체크인이 더 남았어요  " } });
    fireEvent.click(confirm);
    expect(await screen.findByRole("link", { name: "행사 설정" }, { timeout: 4000 })).toBeInTheDocument();
    expect(posted).toEqual([{ expectedLifecycleVersion: 5, reason: "체크인이 더 남았어요" }]);
    expect(screen.queryByRole("heading", { name: "행사가 종료됐어요" })).not.toBeInTheDocument();
  });

  it("does not offer reopen on an active event", async () => {
    server.use(http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ACTIVE", 1))));
    await openApp(`/events/${EVENT}/settings`);
    expect(await screen.findByRole("button", { name: "행사 종료" }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "행사 다시 열기" })).not.toBeInTheDocument();
  });

  it("does not offer reopen to someone who is not an event owner", async () => {
    const posted: unknown[] = [];
    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ENDED", 2))),
      http.get("/api/v1/operator/events/:eventId/operators", () =>
        HttpResponse.json({
          items: [{ userId: localUsers[0].userId, displayName: "Local owner", role: "MANAGER" }],
          page: { number: 0, size: 50, totalItems: 1, totalPages: 1 },
        }),
      ),
      http.post("/api/v1/operator/events/:eventId/reopen", async ({ request }) => {
        posted.push(await request.json());
        return new HttpResponse(null, { status: 200 });
      }),
    );
    await openApp(`/events/${EVENT}/settings`);
    expect(await screen.findByText(/행사 Owner만 다시 열 수 있어요/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "행사 다시 열기" })).not.toBeInTheDocument();
    expect(posted).toEqual([]);
  });

  it("sends a direct reopen address to settings", async () => {
    server.use(http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ENDED", 2))));
    await openApp(`/events/${EVENT}/reopen`);
    expect(await screen.findByRole("heading", { name: "행사 설정" }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "행사를 다시 열까요?" })).not.toBeInTheDocument();
  });

  it("asks to reload when the version changed", async () => {
    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ENDED", 2))),
      http.post("/api/v1/operator/events/:eventId/reopen", () => problemResponse(409, "CONCURRENT_MODIFICATION")),
    );
    await openApp(`/events/${EVENT}/reopen`, { from: "settings" });
    fireEvent.change(await screen.findByRole("textbox", { name: "다시 여는 이유" }, { timeout: 4000 }), {
      target: { value: "사유" },
    });
    fireEvent.click(screen.getByRole("button", { name: "행사 다시 열기" }));
    expect(await screen.findByRole("heading", { name: "다른 변경이 먼저 반영됐어요" })).toBeInTheDocument();
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });

  it("shows a retry line for other failures and keeps the reason", async () => {
    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ENDED", 2))),
      http.post("/api/v1/operator/events/:eventId/reopen", () => problemResponse(400, "VALIDATION_FAILED")),
    );
    await openApp(`/events/${EVENT}/reopen`, { from: "settings" });
    fireEvent.change(await screen.findByRole("textbox", { name: "다시 여는 이유" }, { timeout: 4000 }), {
      target: { value: "사유" },
    });
    fireEvent.click(screen.getByRole("button", { name: "행사 다시 열기" }));
    expect(await screen.findByText("다시 열지 못했어요. 잠시 후 다시 시도해 주세요.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "다시 여는 이유" })).toHaveValue("사유");
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });
});
