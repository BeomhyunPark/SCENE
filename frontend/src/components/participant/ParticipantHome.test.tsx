import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { seedCheckIn } from "../../mocks/checkInStore";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { createForm, setAccepting } from "../../mocks/formStore";
import { assign, createGroup, publish, readBoard } from "../../mocks/groupStore";
import { setLifecycle } from "../../mocks/operatorStore";
import { submitPublicApplication } from "../../mocks/participantStore";
import { server } from "../../mocks/server";
import { EMPTY_NOTICES, homeBody, ROOMS_NOT_PUBLISHED, SCHEDULE_NOT_PUBLISHED, UPDATES } from "../../mocks/participantHomeTestHandlers";

const EVENT = localEvent.eventId;

function me() {
  return http.get("/api/v1/participant/me", () =>
    HttpResponse.json({ participantId: "person-1", eventId: EVENT, spaceId: "space-1", name: "김" }),
  );
}

function cards() {
  return [
    http.get("/api/v1/participant/check-in", () =>
      HttpResponse.json({ status: "ENDED", code: null, checkedIn: false, checkedInAt: null }),
    ),
    http.get("/api/v1/participant/group", () =>
      HttpResponse.json({ status: "ASSIGNED", publishedAt: null, group: { name: "1조", leaders: [{ name: "김하늘" }] }, leader: false, members: null }),
    ),
    http.get("/api/v1/participant/updates", () => HttpResponse.json(UPDATES)),
    http.get("/api/v1/participant/schedule", () => HttpResponse.json(SCHEDULE_NOT_PUBLISHED)),
    EMPTY_NOTICES,
    ROOMS_NOT_PUBLISHED,
  ];
}

function home(overrides: Parameters<typeof homeBody>[0] = {}) {
  return http.get("/api/v1/participant/home", () => HttpResponse.json(homeBody(overrides)));
}

function openApp(path = `/participate/${EVENT}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function tabNames() {
  const nav = screen.getByRole("navigation", { name: "참가자 메뉴" });
  return within(nav)
    .getAllByRole("link")
    .map((link) => link.textContent);
}

function cardTitles() {
  return screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
}

describe("participant home (#425)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the five tabs in order and every card when every area is on, without a meal card", async () => {
    server.use(me(), home(), ...cards());
    openApp();
    expect(await screen.findByText("2027 청년부 겨울수련회")).toBeInTheDocument();
    expect(tabNames()).toEqual(["홈", "일정", "공지", "내 조", "내 정보"]);
    expect(screen.getByRole("link", { name: "홈", current: "page" })).toBeInTheDocument();
    expect(cardTitles()).toEqual(["행사", "지금·다음 일정", "최신 공지", "도착 QR", "내 조", "숙소"]);
    expect(screen.queryByText(/식사/)).not.toBeInTheDocument();
    expect(screen.getByText("2027년 1월 22일 – 24일 · 양평 수양관")).toBeInTheDocument();
    expect(await screen.findByText("일정이 올라오면 여기에 보여요.")).toBeInTheDocument();
    expect(await screen.findByText("공지가 올라오면 여기에 보여요.")).toBeInTheDocument();
    expect(screen.queryByText("행사가 끝났어요")).not.toBeInTheDocument();
  });

  it("shows 내 차량 before the arrival QR once vehicles are published (DEC-118)", async () => {
    server.use(
      me(),
      home({ features: { rides: true } }),
      ...cards(),
      http.get("/api/v1/participant/rides", () =>
        HttpResponse.json({
          status: "ASSIGNED",
          publishedAt: "2027-01-20T09:00:00Z",
          myRide: { name: "1호차", meetingPoint: "교회 앞 주차장", departureDay: 1, departureDate: "2027-01-22", departureTime: "07:30", driverNote: "기사 비밀" },
        }),
      ),
    );
    openApp();
    expect(await screen.findByText("1호차")).toBeInTheDocument();
    expect(cardTitles()).toEqual(["행사", "지금·다음 일정", "최신 공지", "내 차량", "도착 QR", "내 조", "숙소"]);
    const card = screen.getByRole("region", { name: "내 차량" });
    expect(within(card).getByText("교회 앞 주차장")).toBeInTheDocument();
    expect(within(card).getByText("1월 22일 (금) 07:30")).toBeInTheDocument();
    expect(screen.queryByText("기사 비밀")).not.toBeInTheDocument();
  });

  it("shows 회비 with the account copy and 확인 전 when the fee feature is on (DEC-132)", async () => {
    server.use(
      me(),
      home({ features: { fees: true } }),
      ...cards(),
      http.get("/api/v1/participant/fee", () =>
        HttpResponse.json({ status: "UNPAID", amount: 150000, guide: "국민은행 123456-01-234567 예금주 사랑의교회", dueDate: "2027-02-15", paidAt: null }),
      ),
    );
    openApp();
    const card = await screen.findByRole("region", { name: "회비" });
    expect(await within(card).findByText("150,000원")).toBeInTheDocument();
    expect(within(card).getByText("확인 전")).toBeInTheDocument();
    expect(within(card).getByText("2월 15일 (월)")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "계좌번호 123456-01-234567 복사" })).toBeInTheDocument();
  });

  it("says 입금 확인됨 and has no fee card while the feature is off (DEC-132)", async () => {
    server.use(
      me(),
      home({ features: { fees: true } }),
      ...cards(),
      http.get("/api/v1/participant/fee", () =>
        HttpResponse.json({ status: "PAID", amount: 80000, guide: null, dueDate: null, paidAt: "2027-01-10T01:00:00Z" }),
      ),
    );
    const view = openApp();
    const card = await screen.findByRole("region", { name: "회비" });
    expect(await within(card).findByText("입금 확인됨")).toBeInTheDocument();
    expect(within(card).getByText("80,000원")).toBeInTheDocument();
    view.unmount();

    server.use(home());
    openApp();
    await screen.findByText("2027 청년부 겨울수련회");
    expect(cardTitles()).not.toContain("회비");
  });

  it("shows the bus and both flights in one card with each airport and time (DEC-134)", async () => {
    const flight = { kind: "FLIGHT", leg: "OUTBOUND", name: "KE689", meetingPoint: "ICN", departureDay: 1, departureDate: "2027-03-02", departureTime: "10:30", arrivalPoint: "PNH", arrivalDay: 1, arrivalDate: "2027-03-02", arrivalTime: "13:20" };
    const bus = { kind: "VEHICLE", leg: "OUTBOUND", name: "1호차", meetingPoint: "교회 앞", departureDay: 1, departureDate: "2027-03-02", departureTime: "05:30" };
    server.use(
      me(),
      home({ features: { rides: true } }),
      ...cards(),
      http.get("/api/v1/participant/rides", () =>
        HttpResponse.json({
          status: "ASSIGNED",
          publishedAt: "2027-01-20T09:00:00Z",
          myRide: bus,
          myRides: [bus, flight, { ...flight, leg: "RETURN", name: "KE690", meetingPoint: "PNH", departureDate: "2027-03-06", departureTime: "23:40", arrivalPoint: "ICN", arrivalDate: "2027-03-07", arrivalTime: "07:00" }],
        }),
      ),
    );
    openApp();
    const card = await screen.findByRole("region", { name: "내 차량·항공편" });
    expect(within(card).getByText("KE689")).toBeInTheDocument();
    expect(within(card).getByText("ICN · 3월 2일 (화) 10:30")).toBeInTheDocument();
    expect(within(card).getByText("PNH · 3월 2일 (화) 13:20")).toBeInTheDocument();
    expect(within(card).getByText("ICN · 3월 7일 (일) 07:00")).toBeInTheDocument();
    expect(within(card).getByText("교회 앞")).toBeInTheDocument();
    expect(within(card).getAllByText("올 때")).toHaveLength(1);
    expect(within(card).getAllByText("갈 때")).toHaveLength(2);
  });

  it("says 배정된 차량이 없어요 to someone without a vehicle", async () => {
    server.use(
      me(),
      home({ features: { rides: true } }),
      ...cards(),
      http.get("/api/v1/participant/rides", () => HttpResponse.json({ status: "UNASSIGNED", publishedAt: "2027-01-20T09:00:00Z", myRide: null })),
    );
    openApp();
    expect(await screen.findByText("배정된 차량이 없어요.")).toBeInTheDocument();
  });

  it("leaves out the tabs and cards of areas that are off", async () => {
    server.use(me(), home({ features: { groups: false, rooms: false, notices: false } }), ...cards());
    openApp();
    await screen.findByText("2027 청년부 겨울수련회");
    expect(tabNames()).toEqual(["홈", "일정", "내 정보"]);
    expect(cardTitles()).toEqual(["행사", "지금·다음 일정", "도착 QR"]);
  });

  it("leaves out the arrival QR when check-in is off (#1028)", async () => {
    server.use(me(), home({ features: { checkin: false } }), ...cards());
    openApp();
    await screen.findByText("2027 청년부 겨울수련회");
    expect(cardTitles()).toEqual(["행사", "지금·다음 일정", "최신 공지", "내 조", "숙소"]);
  });

  it("keeps the arrival QR and survey when the server sends no checkin or wrapup key (#1028)", async () => {
    const body = homeBody();
    const features: Record<string, unknown> = { ...body.features };
    delete features.checkin;
    delete features.wrapup;
    server.use(me(), http.get("/api/v1/participant/home", () => HttpResponse.json({ ...body, features })), ...cards());
    openApp();
    await screen.findByText("2027 청년부 겨울수련회");
    expect(cardTitles()).toContain("도착 QR");
  });

  it("keeps each tab on its own address and sends an off area home", async () => {
    server.use(me(), home({ features: { notices: false } }), ...cards());
    openApp(`/participate/${EVENT}/schedule`);
    expect(await screen.findByRole("heading", { name: "일정", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "일정", current: "page" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "내 조" }));
    expect(await screen.findByText("김님의 조")).toBeInTheDocument();
  });

  it("opens home instead of a tab whose area is off", async () => {
    server.use(me(), home({ features: { notices: false } }), ...cards());
    openApp(`/participate/${EVENT}/notices/some-notice`);
    expect(await screen.findByText("2027 청년부 겨울수련회")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "홈", current: "page" })).toBeInTheDocument();
  });

  it("says an ended event is over and folds the completion notice", async () => {
    server.use(
      me(),
      home({ event: { status: "ENDED" }, completionNotice: "참가비 3만원\n<b>계좌</b>" }),
      ...cards(),
    );
    openApp();
    expect(await screen.findByText("행사가 끝났어요")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "지금·다음 일정" })).not.toBeInTheDocument();
    const summary = screen.getByText("신청 안내 보기");
    const details = summary.closest("details")!;
    expect(details.open).toBe(false);
    expect(within(details).getByText(/<b>계좌<\/b>/)).toBeInTheDocument();
  });

  it("marks only the card whose reload failed", async () => {
    let groupFails = false;
    server.use(
      me(),
      home(),
      http.get("/api/v1/participant/group", () =>
        groupFails
          ? HttpResponse.json({ code: "UNEXPECTED" }, { status: 503 })
          : HttpResponse.json({ status: "ASSIGNED", publishedAt: null, group: { name: "1조", leaders: [] }, leader: false, members: null }),
      ),
      http.get("/api/v1/participant/updates", () => HttpResponse.json({ ...UPDATES, group: groupFails ? 1 : 0 })),
      ...cards(),
    );
    openApp();
    const card = await screen.findByRole("region", { name: "내 조" });
    await within(card).findByText("1조");
    groupFails = true;
    // Coming back to the page checks updates at once; the group value changed, so only 내 조 reloads.
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await within(card).findByText("갱신 실패", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(within(card).getByText("1조")).toBeInTheDocument();
    expect(screen.getAllByText("갱신 실패")).toHaveLength(1);
    expect(screen.getByText("행사가 끝났어요.")).toBeInTheDocument();
  });

  it("still shows the always-on tabs and cards when home fails", async () => {
    server.use(me(), http.get("/api/v1/participant/home", () => HttpResponse.json({ code: "UNEXPECTED" }, { status: 500 })), ...cards());
    openApp();
    expect(await screen.findByText("행사 정보를 불러오지 못했어요.", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(tabNames()).toEqual(["홈", "내 정보"]);
    expect(screen.getByRole("region", { name: "도착 QR" })).toBeInTheDocument();
  });

  it("does not read a card again on window focus", async () => {
    let groupReads = 0;
    server.use(
      me(),
      home(),
      http.get("/api/v1/participant/group", () => {
        groupReads += 1;
        return HttpResponse.json({ status: "NOT_PUBLISHED", publishedAt: null, group: null, leader: false, members: null });
      }),
      ...cards(),
    );
    openApp();
    await screen.findByText("조가 공개되면 여기에 보여요.");
    act(() => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(groupReads).toBe(1);
  });
});

describe("participant home on the mock server", () => {
  it("shows a published group after the next updates check", async () => {
    const owner = localUsers[0].userId;
    const form = createForm(EVENT, owner, {});
    if ("code" in form) throw new Error(form.code);
    setLifecycle(EVENT, "ACTIVE", 1);
    setAccepting(EVENT, form.formId, owner, { acceptingApplications: true });
    const answers = form.fields.flatMap((field) => {
      if (field.systemKey === "NAME") return [{ fieldId: field.fieldId, text: "김민수" }];
      if (field.systemKey === "PHONE") return [{ fieldId: field.fieldId, text: "010-2222-3333" }];
      if (field.systemKey === "COHORT") return [{ fieldId: field.fieldId, text: "94" }];
      return [];
    });
    const issued = submitPublicApplication(EVENT, form.formId, { answers, birthDate: "20050315" });
    if ("code" in issued) throw new Error(issued.code);
    // Arrived: the group shows only after the arrival check-in (DEC-110).
    seedCheckIn(EVENT, issued.participantId);
    openApp();
    expect(await screen.findByText("Local event")).toBeInTheDocument();
    // A local event with no type turns only 일정·공지 on; groups appear once published.
    expect(tabNames()).toEqual(["홈", "일정", "공지", "내 정보"]);

    const created = createGroup(EVENT, owner, { name: "1조" });
    if (!("group" in created)) throw new Error("group");
    assign(EVENT, owner, { changes: [{ participantId: issued.participantId, fromGroupId: null, toGroupId: created.group.groupId }] });
    const board = readBoard(EVENT, owner);
    if (!("boardVersion" in board)) throw new Error("board");
    expect(publish(EVENT, owner, { expectedBoardVersion: board.boardVersion, confirmUnassigned: true })).toMatchObject({ result: "PUBLISHED" });

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const card = await screen.findByRole("region", { name: "내 조" });
    expect(await within(card).findByText("1조")).toBeInTheDocument();
    expect(tabNames()).toEqual(["홈", "일정", "공지", "내 조", "내 정보"]);
  });
});
