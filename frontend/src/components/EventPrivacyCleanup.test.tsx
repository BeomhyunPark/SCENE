import { fireEvent, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { server } from "../mocks/server";
import { chooseOptionByLabel } from "../test/select";

const EVENT = localEvent.eventId;
const NAME = "2027 겨울 수련회";

function eventBody(status: string) {
  return {
    eventId: EVENT,
    name: NAME,
    lifecycleStatus: status,
    lifecycleVersion: 3,
    startDate: null,
    endDate: null,
    place: null,
    eventType: null,
  };
}

function cleanupState(participants: number, lastRun: unknown = null) {
  return { eventStatus: "ENDED", participants, lastRun };
}

async function openApp(path: string, state?: unknown) {
  await login({ userId: localUsers[0].userId });
  return render(
    <MemoryRouter initialEntries={[state === undefined ? path : { pathname: path, state }]}>
      <App />
    </MemoryRouter>,
  );
}

describe("participant personal data deletion (DEC-113)", () => {
  it("shows the danger zone on an ended event and deletes after the event name is typed", async () => {
    const posted: unknown[] = [];
    let participants = 12;
    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ENDED"))),
      http.get("/api/v1/operator/events/:eventId/privacy-cleanup", () =>
        HttpResponse.json(
          cleanupState(
            participants,
            participants === 0
              ? { executedAt: "2027-03-02T01:00:00Z", executedByDisplayName: "Owner", deletedParticipants: 12 }
              : null,
          ),
        ),
      ),
      http.post("/api/v1/operator/events/:eventId/privacy-cleanup", async ({ request }) => {
        posted.push(await request.json());
        participants = 0;
        return HttpResponse.json(
          cleanupState(0, { executedAt: "2027-03-02T01:00:00Z", executedByDisplayName: "Owner", deletedParticipants: 12 }),
        );
      }),
    );
    await openApp(`/events/${EVENT}/settings`);
    expect(await screen.findByRole("heading", { name: "참가자 개인정보" }, { timeout: 4000 })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "개인정보 삭제" }));

    expect(await screen.findByRole("heading", { name: "참가자 12명의 개인정보를 지울까요?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "명단 내려받기" })).toBeEnabled();
    const confirm = screen.getByRole("button", { name: "개인정보 삭제" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "행사 이름을 입력해 주세요" }), { target: { value: "2027 겨울" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "행사 이름을 입력해 주세요" }), { target: { value: ` ${NAME} ` } });
    fireEvent.click(confirm);

    expect(await screen.findByText(/에 지웠어요\.$/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(posted).toEqual([{ eventName: NAME }]);
    expect(screen.queryByRole("button", { name: "개인정보 삭제" })).not.toBeInTheDocument();
  });

  it("is not offered on a running event or to someone who is not the event owner", async () => {
    server.use(http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ACTIVE"))));
    const first = await openApp(`/events/${EVENT}/settings`);
    expect(await screen.findByRole("button", { name: "행사 종료" }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "참가자 개인정보" })).not.toBeInTheDocument();
    first.unmount();

    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ENDED"))),
      http.get("/api/v1/operator/events/:eventId/operators", () =>
        HttpResponse.json({
          items: [{ userId: localUsers[0].userId, displayName: "Local", role: "MANAGER" }],
          page: { number: 0, size: 50, totalItems: 1, totalPages: 1 },
        }),
      ),
    );
    await openApp(`/events/${EVENT}/settings`);
    expect(await screen.findByText(/행사 Owner만 다시 열 수 있어요/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "참가자 개인정보" })).not.toBeInTheDocument();
  });

  it("tells a Manager who opens the address directly that only the Owner can delete", async () => {
    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ENDED"))),
      http.get("/api/v1/operator/events/:eventId/operators", () =>
        HttpResponse.json({
          items: [{ userId: localUsers[0].userId, displayName: "Local", role: "MANAGER" }],
          page: { number: 0, size: 50, totalItems: 1, totalPages: 1 },
        }),
      ),
      http.get("/api/v1/operator/events/:eventId/privacy-cleanup", () =>
        HttpResponse.json(
          { type: "urn:scene:problem:FORBIDDEN", title: "x", status: 403, code: "FORBIDDEN" },
          { status: 403, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    );
    await openApp(`/events/${EVENT}/privacy`);
    expect(await screen.findByText("행사 Owner만 지울 수 있어요.", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText("불러오지 못했어요")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "개인정보 삭제" })).not.toBeInTheDocument();
  });

  it("says when nobody is left and sends a direct address back to settings", async () => {
    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ENDED"))),
      http.get("/api/v1/operator/events/:eventId/privacy-cleanup", () => HttpResponse.json(cleanupState(0))),
    );
    await openApp(`/events/${EVENT}/privacy`);
    expect(await screen.findByText("이 행사에 저장된 참가자 개인정보가 없어요.", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "개인정보 삭제" })).not.toBeInTheDocument();
  });

  it("keeps the typed name and says so when the server refuses it", async () => {
    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ENDED"))),
      http.get("/api/v1/operator/events/:eventId/privacy-cleanup", () => HttpResponse.json(cleanupState(3))),
      http.post("/api/v1/operator/events/:eventId/privacy-cleanup", () =>
        HttpResponse.json(
          { type: "urn:scene:problem:VALIDATION_FAILED", title: "x", status: 400, code: "VALIDATION_FAILED" },
          { status: 400, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    );
    await openApp(`/events/${EVENT}/privacy`, { from: "settings" });
    fireEvent.change(await screen.findByRole("textbox", { name: "행사 이름을 입력해 주세요" }, { timeout: 4000 }), {
      target: { value: NAME },
    });
    fireEvent.click(screen.getByRole("button", { name: "개인정보 삭제" }));
    expect(await screen.findByText("행사 이름이 맞지 않아요.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "행사 이름을 입력해 주세요" })).toHaveValue(NAME);
  });

  it("lets the Owner shorten how long participants are kept and shows the day (#1395)", async () => {
    const put: unknown[] = [];
    let months = 12;
    const state = () => ({ ...cleanupState(4), retentionMonths: months, deleteOn: months === 12 ? "2028-02-27" : "2027-05-27" });
    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(eventBody("ACTIVE"))),
      http.get("/api/v1/operator/events/:eventId/privacy-cleanup", () => HttpResponse.json(state())),
      http.put("/api/v1/operator/events/:eventId/privacy-cleanup/retention", async ({ request }) => {
        const body = (await request.json()) as { months: number };
        put.push(body);
        months = body.months;
        return HttpResponse.json(state());
      }),
    );
    await openApp(`/events/${EVENT}/settings`);
    const select = await screen.findByRole("combobox", { name: "참가자 정보 보관" }, { timeout: 4000 });
    expect(select).toHaveTextContent("행사 끝나고 1년");
    expect(await screen.findByText("2028년 2월 27일에 삭제해요.")).toBeInTheDocument();
    chooseOptionByLabel(select, "행사 끝나고 3개월");
    expect(await screen.findByText("2027년 5월 27일에 삭제해요.")).toBeInTheDocument();
    expect(put).toEqual([{ months: 3 }]);
  });
});
