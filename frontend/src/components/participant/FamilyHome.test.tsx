import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../App";
import { localEvent } from "../../mocks/fixtures/seed";
import { problem } from "../../mocks/problem";
import { server } from "../../mocks/server";
import { EMPTY_NOTICES, homeBody, ROOMS_NOT_PUBLISHED, SCHEDULE_NOT_PUBLISHED, UPDATES } from "../../mocks/participantHomeTestHandlers";

const EVENT = localEvent.eventId;
const FIRST = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";

/** Every personal read with the `participantId` it carried ("" for none). */
function personal(seen: string[]) {
  const record = (request: Request) => {
    const url = new URL(request.url);
    seen.push(`${url.pathname} ${url.searchParams.get("participantId") ?? ""}`);
    return url.searchParams.get("participantId");
  };
  const fieldId = "field-name";
  return [
    http.get("/api/v1/participant/me", () => HttpResponse.json({ participantId: FIRST, eventId: EVENT, spaceId: "space-1", name: "김첫째" })),
    http.get("/api/v1/participant/check-in", ({ request }) => {
      const member = record(request);
      return HttpResponse.json({ status: "AVAILABLE", code: member === SECOND ? "CODE-SECOND" : "CODE-FIRST", checkedIn: false, checkedInAt: null });
    }),
    http.get("/api/v1/participant/check-in/family", ({ request }) => {
      seen.push(`${new URL(request.url).pathname} ${new URL(request.url).searchParams.get("participantId") ?? ""}`);
      return HttpResponse.json({
        status: "AVAILABLE",
        code: "SCENE-CF1.family",
        members: [
          { participantId: FIRST, checkedIn: true, checkedInAt: "2027-07-20T00:12:00Z" },
          { participantId: SECOND, checkedIn: false, checkedInAt: null },
        ],
      });
    }),
    http.get("/api/v1/participant/group", ({ request }) => {
      const member = record(request);
      return HttpResponse.json({
        status: "ASSIGNED",
        publishedAt: null,
        group: { name: member === SECOND ? "2조" : "1조", leaders: [{ name: "조장" }] },
        leader: false,
        members: null,
      });
    }),
    http.get("/api/v1/participant/rooms", ({ request }) => {
      record(request);
      return HttpResponse.json({ status: "NOT_PUBLISHED", publishedAt: null, rosterScope: "ALL", notLodging: false, myRoom: null, rooms: null });
    }),
    http.get("/api/v1/participant/application", ({ request }) => {
      const member = record(request);
      return HttpResponse.json({
        applicationId: member === SECOND ? "app-2" : "app-1",
        formId: "form-1",
        revision: 1,
        submittedAt: "2026-12-16T00:00:00Z",
        acceptingEdits: true,
        checkedIn: false,
        fields: [{ fieldId, kind: "SYSTEM", systemKey: "NAME", label: "이름", position: 0, answerType: "TEXT", required: true, hidden: false, config: {} }],
        answers: [{ fieldId, value: { text: member === SECOND ? "김둘째" : "김첫째" } }],
      });
    }),
    http.get("/api/v1/participant/updates", () => HttpResponse.json(UPDATES)),
    http.get("/api/v1/participant/schedule", () => HttpResponse.json(SCHEDULE_NOT_PUBLISHED)),
    EMPTY_NOTICES,
    ROOMS_NOT_PUBLISHED,
  ];
}

function home(family: { participantId: string; name: string }[]) {
  return http.get("/api/v1/participant/home", () =>
    HttpResponse.json(homeBody({ participant: { name: "김첫째", applicationStatus: "SUBMITTED" }, family, applyFormId: null })),
  );
}

function openApp(path = `/participate/${EVENT}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const TWO = [
  { participantId: FIRST, name: "김첫째" },
  { participantId: SECOND, name: "김둘째" },
];

describe("a guardian's children together (DEC-130 §5)", () => {
  it("shows shared cards once and each child's own cards under the name", async () => {
    const seen: string[] = [];
    server.use(home(TWO), ...personal(seen));
    openApp();
    const first = await screen.findByRole("region", { name: "김첫째" });
    const second = screen.getByRole("region", { name: "김둘째" });
    expect(screen.getAllByRole("heading", { name: "행사" })).toHaveLength(1);
    expect(screen.getByText("김첫째, 김둘째님, 참가 신청을 마쳤어요.")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "최신 공지" })).toHaveLength(1);
    expect(await within(first).findByText("1조")).toBeInTheDocument();
    expect(await within(second).findByText("2조")).toBeInTheDocument();
    expect(seen).toContain(`/api/v1/participant/group ${SECOND}`);
  });

  it("asks 참석 확인 of each child, with no name header for one who is not asked (DEC-180)", async () => {
    server.use(
      home(TWO),
      http.get("/api/v1/participant/attendance-check", ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get("participantId") === SECOND
            ? { closesOn: "2027-07-14", state: "NONE" }
            : { closesOn: null, state: null },
        ),
      ),
      ...personal([]),
    );
    openApp();
    const second = await screen.findByRole("region", { name: "김둘째 참석 확인" });
    expect(within(second).getByRole("button", { name: "변경 없음" })).toBeInTheDocument();
    expect(within(second).getByText("7월 14일(수)까지")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "김첫째 참석 확인" })).not.toBeInTheDocument();
  });

  it("shows one family QR with each child's arrival, and a child's own QR on demand (DEC-135)", async () => {
    const seen: string[] = [];
    server.use(home(TWO), ...personal(seen));
    openApp();
    expect(await screen.findByRole("img", { name: "가족 도착 QR" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "도착 QR" })).toHaveLength(1);
    expect(within(screen.getByRole("region", { name: "김첫째" })).queryByRole("heading", { name: "도착 QR" })).not.toBeInTheDocument();
    const lines = screen.getByRole("list", { name: "아이별 도착" });
    expect(within(lines).getByText(/도착 확인됨/)).toBeInTheDocument();
    // The family value is the session's own: no participantId; no child QR is read until asked.
    expect(seen).toContain("/api/v1/participant/check-in/family ");
    expect(seen.filter((line) => line.startsWith("/api/v1/participant/check-in "))).toHaveLength(0);
    fireEvent.click(within(lines).getByRole("button", { name: "김둘째 QR" }));
    expect(await within(lines).findByRole("img", { name: "도착 QR" })).toBeInTheDocument();
    expect(seen).toContain(`/api/v1/participant/check-in ${SECOND}`);
    expect(within(lines).getByRole("button", { name: "김둘째 QR" })).toHaveAttribute("aria-expanded", "true");
  });

  it("turns a child's line to 귀가 확인됨 once the desk records the 귀가 (참가홈-기타)", async () => {
    server.use(
      http.get("/api/v1/participant/check-in/family", () =>
        HttpResponse.json({
          status: "AVAILABLE",
          code: "SCENE-CF1.family",
          members: [
            { participantId: FIRST, checkedIn: true, checkedInAt: "2027-07-20T00:12:00Z", departedAt: "2027-07-20T09:30:00Z" },
            { participantId: SECOND, checkedIn: true, checkedInAt: "2027-07-20T00:12:00Z", departedAt: "2027-07-20T09:30:00Z" },
          ],
        }),
      ),
      home(TWO),
      ...personal([]),
    );
    openApp();
    const lines = await screen.findByRole("list", { name: "아이별 도착" });
    expect(await within(lines).findAllByText("귀가 확인됨 · 7월 20일 18:30")).toHaveLength(2);
    expect(screen.queryByText(/귀가할 때 접수처에/)).not.toBeInTheDocument();
  });

  it("shows the full room table from a child who has checked in, not only the signed-in one (참가숙소-16)", async () => {
    const board = [{ roomId: "room-1", name: "301호", locationNote: null, genderLabel: null, members: [{ name: "김둘째", cohort: null }] }];
    server.use(
      http.get("/api/v1/participant/rooms", ({ request }) =>
        new URL(request.url).searchParams.get("participantId") === SECOND
          ? HttpResponse.json({
              status: "ASSIGNED",
              publishedAt: "2027-07-20T00:00:00Z",
              rosterScope: "ALL",
              notLodging: false,
              myRoom: { roomId: "room-1", name: "301호", locationNote: null, genderLabel: null, members: [{ name: "김둘째", cohort: null, gender: null, me: true }] },
              rooms: board,
            })
          : HttpResponse.json({ status: "BEFORE_CHECK_IN", publishedAt: null, rosterScope: "ALL", notLodging: false, myRoom: null, rooms: null }),
      ),
      home(TWO),
      ...personal([]).filter((handler) => !handler.info.path.toString().endsWith("/rooms")),
    );
    openApp(`/participate/${EVENT}/rooms`);
    const roster = await screen.findByRole("region", { name: /전체 방 배정표/ });
    expect(within(roster).getByText("김둘째")).toBeInTheDocument();
  });

  it("falls back to each child's own QR when there is no family value", async () => {
    const seen: string[] = [];
    server.use(
      http.get("/api/v1/participant/check-in/family", () => problem(404, "RESOURCE_NOT_FOUND")),
      home(TWO),
      ...personal(seen),
    );
    openApp();
    await waitFor(() => expect(screen.getAllByRole("img", { name: "도착 QR" })).toHaveLength(2));
    expect(seen).toContain("/api/v1/participant/check-in ");
    expect(seen).toContain(`/api/v1/participant/check-in ${SECOND}`);
    expect(seen).not.toContain(`/api/v1/participant/check-in ${FIRST}`);
  });

  it("shows each child's group on the 내 조 tab", async () => {
    server.use(home(TWO), ...personal([]));
    openApp(`/participate/${EVENT}/group`);
    const second = await screen.findByRole("region", { name: "김둘째" });
    expect(await within(second).findByText("2조")).toBeInTheDocument();
    expect(await within(screen.getByRole("region", { name: "김첫째" })).findByText("1조")).toBeInTheDocument();
  });

  it("shows each child's application with its own 수정하기 on 내 정보", async () => {
    server.use(home(TWO), ...personal([]));
    openApp(`/participate/${EVENT}/me`);
    const second = await screen.findByRole("region", { name: "김둘째" });
    expect(await within(second).findByText("김둘째", { selector: "dd" })).toBeInTheDocument();
    expect(within(second).getByRole("link", { name: "수정하기" })).toHaveAttribute(
      "href",
      `/participate/${EVENT}/me/edit?for=${SECOND}`,
    );
    const first = screen.getByRole("region", { name: "김첫째" });
    expect(within(first).getByRole("link", { name: "수정하기" })).toHaveAttribute("href", `/participate/${EVENT}/me/edit`);
    expect(screen.queryByText("다른 사람으로 보기")).not.toBeInTheDocument();
  });

  it("looks exactly as before with one person: no name header and no participantId", async () => {
    const seen: string[] = [];
    server.use(home([{ participantId: FIRST, name: "김첫째" }]), ...personal(seen));
    openApp();
    expect(await screen.findByText("1조")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "김첫째" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "도착 QR" })).toHaveLength(1);
    expect(seen).not.toContain("/api/v1/participant/check-in/family ");
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((line) => line.endsWith(" "))).toBe(true);
  });
});
