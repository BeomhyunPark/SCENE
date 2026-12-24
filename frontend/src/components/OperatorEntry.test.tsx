import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { createEvent } from "../api/events";
import { isApiError } from "../api/errors";
import { getMe, login } from "../api/session";
import { localUsers } from "../mocks/fixtures/seed";
import { server } from "../mocks/server";
import { operatorRequests } from "../mocks/operatorStore";
import { taskSuggestState } from "../mocks/handlers/taskSuggest";
import { makeNewEvent } from "../test/newEvent";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

async function signIn() {
  renderAt("/login");
  fireEvent.click(await screen.findByRole("button", { name: "들어가기" }));
  expect(await screen.findByRole("heading", { level: 1, name: "행사" })).toBeInTheDocument();
  await screen.findByRole("link", { name: "새 행사" });
}

describe("operator entry", () => {
  it("sends an anonymous visit to login", async () => {
    renderAt("/events");
    expect(await screen.findByRole("heading", { name: "SCENE 시작하기" })).toBeInTheDocument();
    expect(screen.getByText("개발 중에는 아래 개발용 로그인으로 들어가요.")).toBeInTheDocument();
  });

  it("shows the space name and the seeded event after dev login", async () => {
    await signIn();
    expect(await screen.findByRole("link", { name: /Local event/ })).toBeInTheDocument();
    // One organization: its name is in the account menu, not a "Local space의 행사" title, and no count (#656).
    expect(screen.getAllByRole("button", { name: /^계정과 조직: Local space/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: "Local space의 행사" })).toBeNull();
    expect(screen.queryByText(/개의 행사/)).toBeNull();
    // The line that repeated the "행사" title is gone (#483).
    expect(screen.queryByText("준비 중인 행사와 종료된 기록을 한곳에서 관리해요.")).toBeNull();
  });

  it("creates an event with the retreat code and shows the server dates", async () => {
    await signIn();
    fireEvent.click(screen.getByRole("link", { name: "새 행사" }));
    expect(await screen.findByRole("heading", { name: "새 행사 만들기" })).toBeInTheDocument();
    // 어떤 행사인가요? → 언제, 어디서 하나요? → 행사 만들기 (#1185).
    await makeNewEvent({ name: "가을 수련회", start: "2026-10-24", end: "2026-10-25", place: "드림홀" });
    // The event home is titled 홈; the event name is in the event switcher (#656).
    expect(await screen.findByRole("heading", { level: 1, name: "홈" })).toBeInTheDocument();
    expect(screen.getAllByText("가을 수련회").length).toBeGreaterThan(0);
    expect(screen.getByText("2026년 10월 24일 – 2026년 10월 25일 · 드림홀")).toBeInTheDocument();
    const created = operatorRequests.find((request) => request.method === "POST");
    expect(created?.body).toEqual({
      name: "가을 수련회",
      startDate: "2026-10-24",
      endDate: "2026-10-25",
      place: "드림홀",
      eventType: "RETREAT",
    });
    await waitFor(() => {
      const read = operatorRequests.find(
        // The detail read itself, not the home's summary or task reads under the same path.
        (request) => request.method === "GET" && /^\/api\/v1\/operator\/events\/[^/?]+$/.test(request.url),
      );
      expect(read?.response).toMatchObject({ eventType: "RETREAT" });
    });
  });

  it("keeps the form on the page when the place is rejected", async () => {
    server.use(
      http.post("/api/v1/operator/spaces/:spaceId/events", () =>
        HttpResponse.json(
          {
            type: "urn:scene:problem:validation-failed",
            title: "Validation failed",
            status: 400,
            detail: "hidden",
            code: "VALIDATION_FAILED",
            traceId: "mock-trace",
            errors: [{ field: "place" }],
          },
          { status: 400, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    );
    await signIn();
    fireEvent.click(screen.getByRole("link", { name: "새 행사" }));
    await makeNewEvent({ name: "가을 수련회", place: "드림홀" });
    expect(await screen.findByRole("alert")).toHaveTextContent("장소를 확인해 주세요.");
    expect(screen.getByRole("heading", { name: "새 행사 만들기" })).toBeInTheDocument();
    expect(screen.queryByText("hidden")).not.toBeInTheDocument();
  });

  it("shows the empty organization state", async () => {
    server.use(
      http.get("/api/v1/operator/spaces", () =>
        HttpResponse.json({
          items: [],
          page: { number: 0, size: 50, totalItems: 0, totalPages: 0 },
        }),
      ),
      // No organization and no event either (#387): a collaborator would see 협력 중인 행사 instead.
      http.get("/api/v1/operator/events", () =>
        HttpResponse.json({
          items: [],
          page: { number: 0, size: 100, totalItems: 0, totalPages: 0 },
        }),
      ),
    );
    renderAt("/login");
    fireEvent.click(await screen.findByRole("button", { name: "들어가기" }));
    expect(await screen.findByText("아직 들어간 조직이 없어요")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "조직 찾기" })).toHaveAttribute("href", "/find-organization");
  });

  it("signs out from the account menu and asks for login again", async () => {
    await signIn();
    fireEvent.click(screen.getAllByRole("button", { name: /^계정과 조직/ })[0]);
    fireEvent.click(screen.getByRole("menuitem", { name: "로그아웃" }));
    expect(await screen.findByRole("heading", { name: "SCENE 시작하기" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "행사" })).toBeNull();
    await expect(getMe()).rejects.toMatchObject({ status: 401 });
  });

  it("stays signed in and says so when sign-out fails", async () => {
    await signIn();
    server.use(http.post("/api/v1/operator/auth/logout", () => HttpResponse.error()));
    fireEvent.click(screen.getAllByRole("button", { name: /^계정과 조직/ })[0]);
    fireEvent.click(screen.getByRole("menuitem", { name: "로그아웃" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("로그아웃하지 못했어요. 다시 시도해 주세요.");
    expect(screen.getByRole("heading", { level: 1, name: "행사" })).toBeInTheDocument();
  });

  it("treats an already ended session as signed out", async () => {
    await signIn();
    server.use(
      http.post("/api/v1/operator/auth/logout", () =>
        HttpResponse.json({ status: 401, code: "AUTHENTICATION_REQUIRED" }, { status: 401 }),
      ),
    );
    fireEvent.click(screen.getAllByRole("button", { name: /^계정과 조직/ })[0]);
    fireEvent.click(screen.getByRole("menuitem", { name: "로그아웃" }));
    expect(await screen.findByRole("heading", { name: "SCENE 시작하기" })).toBeInTheDocument();
  });

  it("says when the event cannot be found", async () => {
    await login({ userId: localUsers[0].userId });
    renderAt("/events/00000000-0000-4000-8000-000000000099");
    expect(await screen.findByText("행사를 찾을 수 없어요")).toBeInTheDocument();
  });

  it("asks AI for a 준비 일정 after 언제, 어디서 and puts in only the picked ones (#1185)", async () => {
    await signIn();
    fireEvent.click(screen.getByRole("link", { name: "새 행사" }));
    fireEvent.click(await screen.findByRole("button", { name: "수련회" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "행사명" }), { target: { value: "겨울 수련회" } });
    fireEvent.change(document.getElementById("event-start-picker")!, { target: { value: "2027-02-25" } });
    fireEvent.change(document.getElementById("event-end-picker")!, { target: { value: "2027-02-27" } });
    fireEvent.click(await screen.findByRole("button", { name: "준비 일정 추천받고 만들기" }));
    const plan = await screen.findByRole("group", { name: "준비 일정" });
    expect(plan).toBeInTheDocument();
    expect(operatorRequests.filter((request) => request.method === "POST" && /\/events$/.test(request.url))).toHaveLength(1);
    fireEvent.click(await screen.findByRole("checkbox", { name: /회비 안내/ }));
    const add = await screen.findByRole("button", { name: "할 일 넣기 (4)" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    expect(await screen.findByRole("heading", { level: 1, name: "홈" })).toBeInTheDocument();
    const titles = operatorRequests
      .filter((request) => request.method === "POST" && /\/tasks$/.test(request.url))
      .map((request) => (request.body as { title: string }).title);
    expect(titles).toEqual(["숙소·식당 예약 확인", "차량 배차", "프로그램 준비물 정리", "안전·응급 대비"]);
  });

  it("saves 목적·대상·예산 with the new event before the AI is asked (#1208)", async () => {
    await signIn();
    fireEvent.click(screen.getByRole("link", { name: "새 행사" }));
    fireEvent.click(await screen.findByRole("button", { name: "수련회" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "행사명" }), { target: { value: "개요 수련회" } });
    fireEvent.change(document.getElementById("event-start-picker")!, { target: { value: "2027-02-25" } });
    fireEvent.change(screen.getByRole("textbox", { name: "목적 (선택)" }), { target: { value: " 새가족 정착 " } });
    fireEvent.change(screen.getByRole("textbox", { name: "대상 (선택)" }), { target: { value: "청년부 30명" } });
    fireEvent.change(screen.getByRole("textbox", { name: "예산 (선택)" }), { target: { value: "삼백" } });
    fireEvent.click(screen.getByRole("button", { name: "준비 일정 추천받고 만들기" }));
    expect(await screen.findByText("예산은 숫자로 넣어 주세요.")).toBeInTheDocument();
    expect(operatorRequests.some((request) => request.method === "POST" && /\/events$/.test(request.url))).toBe(false);

    fireEvent.change(screen.getByRole("textbox", { name: "예산 (선택)" }), { target: { value: "300" } });
    fireEvent.click(screen.getByRole("button", { name: "준비 일정 추천받고 만들기" }));
    expect(await screen.findByRole("group", { name: "준비 일정" })).toBeInTheDocument();
    const put = operatorRequests.find((request) => request.method === "PUT" && request.url.endsWith("/overview"));
    expect(put?.body).toEqual({ purpose: "새가족 정착", audience: "청년부 30명", budgetWon: 3_000_000 });
  });

  it("sends no overview when its boxes are left empty (#1208)", async () => {
    await signIn();
    fireEvent.click(screen.getByRole("link", { name: "새 행사" }));
    await makeNewEvent({ name: "빈 개요" });
    expect(await screen.findByRole("heading", { level: 1, name: "홈" })).toBeInTheDocument();
    expect(operatorRequests.some((request) => request.url.endsWith("/overview") && request.method === "PUT")).toBe(false);
  });

  it("keeps the event and offers to ask again when the AI fails (#1185)", async () => {
    taskSuggestState.mode = "failed";
    try {
      await signIn();
      fireEvent.click(screen.getByRole("link", { name: "새 행사" }));
      fireEvent.click(await screen.findByRole("button", { name: "수련회" }));
      fireEvent.change(await screen.findByRole("textbox", { name: "행사명" }), { target: { value: "실패" } });
      fireEvent.change(document.getElementById("event-start-picker")!, { target: { value: "2027-02-25" } });
      fireEvent.click(await screen.findByRole("button", { name: "준비 일정 추천받고 만들기" }));
      expect(await screen.findByText("추천을 받지 못했어요.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "다시 추천받기" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "건너뛰기" }));
      expect(await screen.findByRole("heading", { level: 1, name: "홈" })).toBeInTheDocument();
    } finally {
      taskSuggestState.mode = "ok";
    }
  });

  it("opens the plan before the AI has answered and fills it one by one (#1363)", async () => {
    let send: (text: string) => void = () => undefined;
    let close: () => void = () => undefined;
    server.use(
      http.post("/api/v1/operator/events/:eventId/task-suggest/stream", () => {
        const body = new ReadableStream({
          start(controller) {
            send = (text) => controller.enqueue(new TextEncoder().encode(text));
            close = () => controller.close();
          },
        });
        return new HttpResponse(body, { headers: { "Content-Type": "text/event-stream" } });
      }),
    );
    const task = (title: string) => `event: task\ndata: ${JSON.stringify({ title, checklist: [], dueDate: null })}\n\n`;
    await signIn();
    fireEvent.click(screen.getByRole("link", { name: "새 행사" }));
    fireEvent.click(await screen.findByRole("button", { name: "수련회" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "행사명" }), { target: { value: "하나씩" } });
    fireEvent.change(document.getElementById("event-start-picker")!, { target: { value: "2027-02-25" } });
    fireEvent.click(await screen.findByRole("button", { name: "준비 일정 추천받고 만들기" }));
    expect(await screen.findByRole("group", { name: "준비 일정" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "건너뛰기" })).toBeEnabled();

    // An event may arrive in two pieces.
    await waitFor(() => expect(() => send(task("장소 확정") + task("회비 안내").slice(0, 25))).not.toThrow());
    expect(await screen.findByRole("checkbox", { name: /장소 확정/ })).toBeChecked();
    expect(screen.getByText("미정")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /회비 안내/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "할 일 넣기 (1)" })).toBeDisabled();

    // The connection drops: what came stays and can be put in, or asked again.
    send(task("회비 안내").slice(25));
    close();
    expect(await screen.findByText("추천을 다 받지 못했어요.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "할 일 넣기 (2)" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "다시 추천받기" })).toBeEnabled();
  });

  it("asks the type and both days before it creates, and goes back to the type on a type error (#1185)", async () => {
    await signIn();
    fireEvent.click(screen.getByRole("link", { name: "새 행사" }));
    // Nothing to type on the first step: a card is the answer.
    expect(await screen.findByRole("group", { name: "어떤 행사인가요?" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "행사명" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "성경학교" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "행사명" }), { target: { value: "이름만" } });
    fireEvent.click(screen.getByRole("button", { name: "추천 없이 만들기" }));
    expect(await screen.findByText("기간을 넣어 주세요.")).toBeInTheDocument();
    expect(operatorRequests.some((request) => request.method === "POST")).toBe(false);
    // One day is one pick: the last day follows the first.
    fireEvent.change(document.getElementById("event-start-picker")!, { target: { value: "2026-10-24" } });
    fireEvent.click(screen.getByRole("button", { name: "추천 없이 만들기" }));
    expect(await screen.findByRole("heading", { level: 1, name: "홈" })).toBeInTheDocument();
    const created = operatorRequests.find((request) => request.method === "POST");
    // 날마다 도착·귀가 (#1305): a 성경학교 starts daily; a 수련회 sends no such key (above).
    expect(created?.body).toEqual({
      name: "이름만",
      startDate: "2026-10-24",
      endDate: "2026-10-24",
      eventType: "BIBLE_SCHOOL",
      checkInDaily: true,
      words: { cohort: "AGE", meeting: "WORSHIP", group: "CLASS" },
    });

    server.use(
      http.post("/api/v1/operator/spaces/:spaceId/events", () =>
        HttpResponse.json(
          {
            type: "urn:scene:problem:validation-failed",
            title: "Validation failed",
            status: 400,
            code: "VALIDATION_FAILED",
            errors: [{ field: "eventType" }],
          },
          { status: 400, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    );
    // The organization name in SCENE's place leads back to the event list.
    fireEvent.click(document.querySelector<HTMLElement>(".operator-shell__sidebar .operator-shell__logo--space")!);
    fireEvent.click(await screen.findByRole("link", { name: "새 행사" }));
    await makeNewEvent({ name: "다시" });
    expect(await screen.findByText("행사 유형을 다시 골라 주세요.")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "어떤 행사인가요?" })).toBeInTheDocument();
  });

  it("asks a trip abroad its time zone and no one else (#1343)", async () => {
    await signIn();
    fireEvent.click(screen.getByRole("link", { name: "새 행사" }));
    fireEvent.click(await screen.findByRole("button", { name: "수련회" }));
    await screen.findByRole("textbox", { name: "행사명" });
    expect(screen.queryByRole("combobox", { name: "시간대" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "이전" }));
    fireEvent.click(await screen.findByRole("button", { name: "비전트립" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "행사명" }), { target: { value: "캄보디아 비전트립" } });
    fireEvent.change(document.getElementById("event-start-picker")!, { target: { value: "2027-01-20" } });
    fireEvent.change(document.getElementById("event-end-picker")!, { target: { value: "2027-01-27" } });
    const zone = screen.getByRole("combobox", { name: "시간대" });
    expect(zone).toHaveValue("한국");
    // A city finds its country (#1415).
    fireEvent.focus(zone);
    fireEvent.change(zone, { target: { value: "프놈펜" } });
    fireEvent.keyDown(zone, { key: "Enter" });
    expect(zone).toHaveValue("캄보디아");
    fireEvent.click(screen.getByRole("button", { name: "추천 없이 만들기" }));
    expect(await screen.findByRole("heading", { level: 1, name: "홈" })).toBeInTheDocument();
    const created = operatorRequests.find((request) => request.method === "POST");
    expect(created?.body).toMatchObject({ eventType: "VISION_TRIP", timeZone: "Asia/Phnom_Penh" });
  });

  it("gives a space MEMBER no create entry and a notice on /events/new (DEC-077)", async () => {
    const member = localUsers[4].userId;
    await login({ userId: member });
    const list = renderAt("/events");
    expect(await screen.findByRole("heading", { name: "아직 운영하는 행사가 없어요" })).toBeInTheDocument();
    expect(screen.getByText("관리자가 만든 행사에 운영 멤버로 추가되면 여기에 보여요.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "새 행사" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "첫 행사 만들기" })).not.toBeInTheDocument();
    list.unmount();

    renderAt("/events/new");
    expect(
      await screen.findByText("행사는 조직 관리자가 만들어요. 관리자가 만든 행사에 운영 멤버로 추가되면 행사 목록에 보여요."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "행사명" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "행사 만들기" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "행사 목록" }));
    expect(await screen.findByRole("heading", { name: "아직 운영하는 행사가 없어요" })).toBeInTheDocument();

    // The mock answers like the server: a MEMBER's create is FORBIDDEN and stores nothing.
    const spaces = await (await fetch("/api/v1/operator/spaces")).json();
    const refused = await createEvent(spaces.items[0].spaceId, { name: "멤버 행사" }).catch((error: unknown) => error);
    expect(isApiError(refused, "FORBIDDEN")).toBe(true);
  });

  it("shows a refusal when the server forbids the create (DEC-077)", async () => {
    server.use(
      http.post("/api/v1/operator/spaces/:spaceId/events", () =>
        HttpResponse.json(
          { type: "about:blank", title: "Forbidden", status: 403, code: "FORBIDDEN", traceId: "mock-trace" },
          { status: 403, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    );
    await signIn();
    fireEvent.click(screen.getByRole("link", { name: "새 행사" }));
    await makeNewEvent({ name: "가을 수련회" });
    expect(await screen.findByText("행사는 조직 관리자만 만들 수 있어요.")).toBeInTheDocument();
  });
});
