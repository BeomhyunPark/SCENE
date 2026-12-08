import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { createForm, setAccepting } from "../../mocks/formStore";
import { setLifecycle } from "../../mocks/operatorStore";
import { seedCheckIn } from "../../mocks/checkInStore";
import { pageOf } from "../../mocks/notificationStore";
import {
  readOwnApplication,
  reviseAsSomeoneElse,
  submitPublicApplication,
  withdrawnApplications,
} from "../../mocks/participantStore";
import { homeBody } from "../../mocks/participantHomeTestHandlers";
import { server } from "../../mocks/server";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;

/** One applicant on the mock server, signed in by the submit like the real one (DEC-078). */
function applied() {
  const form = createForm(EVENT, OWNER, {});
  if ("code" in form) throw new Error(form.code);
  setLifecycle(EVENT, "ACTIVE", 1);
  setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
  const ids = Object.fromEntries(form.fields.map((field) => [field.systemKey, field.fieldId]));
  const issued = submitPublicApplication(EVENT, form.formId, {
    answers: [
      { fieldId: ids.NAME, text: "김민수" },
      { fieldId: ids.PHONE, text: "010-2222-3333" },
      { fieldId: ids.COHORT, text: "94" },
    ],
    pin: "730914",
  });
  if ("code" in issued) throw new Error(issued.code);
  return { formId: form.formId, ids, participantId: issued.participantId };
}

function openApp(path = `/participate/${EVENT}/me`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function applicationCard() {
  return screen.getByRole("region", { name: "내 신청" });
}

describe("내 정보 (#427)", () => {
  it("shows the answers and saves an edit as a new revision", async () => {
    const { ids } = applied();
    const sent: unknown[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "PUT" && request.url.endsWith("/participant/application")) {
        void request.clone().json().then((body) => sent.push(body));
      }
    });
    openApp();
    const card = await screen.findByRole("region", { name: "내 신청" });
    expect(await within(card).findByText("김민수")).toBeInTheDocument();
    // Own screen, not called by name (fe-handoff §5, #495).
    expect(screen.getByRole("heading", { level: 1, name: "내 정보" })).toBeInTheDocument();
    expect(screen.queryByText(/님의 정보/)).not.toBeInTheDocument();
    expect(within(card).getByText("010-2222-3333")).toBeInTheDocument();
    expect(within(card).getByText("94")).toBeInTheDocument();

    fireEvent.click(within(card).getByRole("link", { name: "고치기" }));
    expect(await screen.findByRole("heading", { name: "신청 고치기" })).toBeInTheDocument();
    const phone = screen.getByLabelText("전화");
    expect(phone).toHaveAttribute("readonly");
    expect(screen.getByText(/전화번호는 고칠 수 없어요/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^또래/), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "저장하기" }));
    expect(await screen.findByText("출생연도 뒤 두 자리를 적어 주세요. 예: 94")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^또래/), { target: { value: "95" } });
    fireEvent.click(screen.getByRole("button", { name: "저장하기" }));

    expect(await screen.findByText("신청을 고쳤어요.")).toBeInTheDocument();
    expect(await within(applicationCard()).findByText("95")).toBeInTheDocument();
    expect(readOwnApplication()?.revision).toBe(2);
    expect(sent).toEqual([
      {
        expectedRevision: 1,
        answers: [
          { fieldId: ids.NAME, text: "김민수" },
          { fieldId: ids.PHONE, text: "010-2222-3333" },
          { fieldId: ids.COHORT, text: "95" },
        ],
      },
    ]);
    server.events.removeAllListeners();
  });

  it("reads the 숙소 again after an application is saved (#718)", async () => {
    applied();
    server.use(http.get("/api/v1/participant/home", () => HttpResponse.json(homeBody())));
    let roomReads = 0;
    server.events.on("request:start", ({ request }) => {
      if (request.method === "GET" && request.url.endsWith("/participant/rooms")) roomReads += 1;
    });
    openApp(`/participate/${EVENT}`);
    await vi.waitFor(() => expect(roomReads).toBe(1));

    fireEvent.click(screen.getByRole("link", { name: /내 정보/ }));
    const card = await screen.findByRole("region", { name: "내 신청" });
    fireEvent.click(await within(card).findByRole("link", { name: "고치기" }));
    fireEvent.change(await screen.findByLabelText(/^또래/), { target: { value: "95" } });
    fireEvent.click(screen.getByRole("button", { name: "저장하기" }));
    expect(await screen.findByText("신청을 고쳤어요.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: /^홈/ }));
    await vi.waitFor(() => expect(roomReads).toBe(2));
    server.events.removeAllListeners();
  });

  it("only reads when edits are closed, even after applications closed", async () => {
    const { formId } = applied();
    setAccepting(EVENT, formId, OWNER, { acceptingApplications: false, acceptingEdits: false });
    openApp();
    await within(await screen.findByRole("region", { name: "내 신청" })).findByText("김민수");
    expect(within(applicationCard()).queryByRole("link", { name: "고치기" })).not.toBeInTheDocument();
    expect(screen.getByText(/지금은 신청을 고치거나 취소할 수 없어요/)).toBeInTheDocument();
    expect(within(applicationCard()).queryByRole("button", { name: "신청 취소" })).not.toBeInTheDocument();
  });

  it("still takes edits after applications closed while edits are open", async () => {
    const { formId } = applied();
    setAccepting(EVENT, formId, OWNER, { acceptingApplications: false });
    openApp();
    expect(await within(await screen.findByRole("region", { name: "내 신청" })).findByRole("link", { name: "고치기" })).toBeInTheDocument();
  });

  it("goes back to read-only when edits close while editing", async () => {
    const { formId } = applied();
    openApp(`/participate/${EVENT}/me/edit`);
    await screen.findByRole("heading", { name: "신청 고치기" });
    setAccepting(EVENT, formId, OWNER, { acceptingEdits: false });
    fireEvent.change(screen.getByLabelText(/^또래/), { target: { value: "95" } });
    fireEvent.click(screen.getByRole("button", { name: "저장하기" }));
    expect(await screen.findByText("지금은 신청을 고칠 수 없어서 저장하지 못했어요.")).toBeInTheDocument();
    expect(within(applicationCard()).queryByRole("link", { name: "고치기" })).not.toBeInTheDocument();
    expect(readOwnApplication()?.revision).toBe(1);
  });

  it("loads the newer answers when someone else saved first", async () => {
    const { ids, participantId } = applied();
    openApp(`/participate/${EVENT}/me/edit`);
    await screen.findByRole("heading", { name: "신청 고치기" });
    reviseAsSomeoneElse(participantId, ids.COHORT, { text: "93" });
    fireEvent.change(screen.getByLabelText(/^또래/), { target: { value: "95" } });
    fireEvent.click(screen.getByRole("button", { name: "저장하기" }));
    expect(await screen.findByText(/다른 곳에서 신청이 바뀌었어요/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^또래/)).toHaveValue("93");
    fireEvent.change(screen.getByLabelText(/^또래/), { target: { value: "95" } });
    fireEvent.click(screen.getByRole("button", { name: "저장하기" }));
    expect(await screen.findByText("신청을 고쳤어요.")).toBeInTheDocument();
    expect(readOwnApplication()?.revision).toBe(3);
  });

  it("says there is no application on 404", async () => {
    applied();
    server.use(http.get("/api/v1/participant/application", () => HttpResponse.json({ code: "RESOURCE_NOT_FOUND" }, { status: 404 })));
    openApp();
    expect(await screen.findByText(/신청이 없어요/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "로그아웃" })).toBeInTheDocument();
  });

  it("changes the six-digit number with the current one", async () => {
    applied();
    openApp();
    fireEvent.click(await screen.findByRole("button", { name: "숫자 6자리 바꾸기" }));
    fireEvent.change(screen.getByLabelText("지금 숫자 6자리"), { target: { value: "111222" } });
    fireEvent.change(screen.getByLabelText("숫자 6자리"), { target: { value: "481207" } });
    fireEvent.change(screen.getByLabelText("한 번 더"), { target: { value: "481207" } });
    fireEvent.click(screen.getByRole("button", { name: "번호 바꾸기" }));
    expect(await screen.findByText("지금 숫자 6자리가 맞지 않아요.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("지금 숫자 6자리"), { target: { value: "730914" } });
    fireEvent.click(screen.getByRole("button", { name: "번호 바꾸기" }));
    expect(await screen.findByText(/번호를 바꿨어요/)).toBeInTheDocument();
  });

  it("withdraws the application with an optional reason and goes to the sign-in screen (#817)", async () => {
    applied();
    const sent: unknown[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST" && request.url.endsWith("/participant/application/withdraw")) {
        void request.clone().json().then((body) => sent.push(body));
      }
    });
    openApp();
    const card = await screen.findByRole("region", { name: "내 신청" });
    fireEvent.click(await within(card).findByRole("button", { name: "신청 취소" }));
    const dialog = screen.getByRole("dialog", { name: "신청을 취소할까요?" });
    // Going back changes nothing.
    fireEvent.click(within(dialog).getByRole("button", { name: "돌아가기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(withdrawnApplications(EVENT)).toHaveLength(0);

    fireEvent.click(within(card).getByRole("button", { name: "신청 취소" }));
    const again = screen.getByRole("dialog", { name: "신청을 취소할까요?" });
    fireEvent.change(within(again).getByLabelText("사유 (선택)"), { target: { value: "  가족 일정이 생겼어요 " } });
    expect(within(again).getByText("운영진만 봐요. 11 / 200자")).toBeInTheDocument();
    fireEvent.click(within(again).getByRole("button", { name: "신청 취소하기" }));

    expect(await screen.findByRole("heading", { name: "신청을 취소했어요" })).toBeInTheDocument();
    expect(screen.getByText(/같은 전화번호와 숫자 6자리로 다시 내 주세요/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "들어가기" })).toBeInTheDocument();
    expect(sent).toEqual([{ reason: "가족 일정이 생겼어요" }]);
    const [withdrawn] = withdrawnApplications(EVENT);
    expect(withdrawn.withdrawal).toMatchObject({ withdrawnBy: "PARTICIPANT", withdrawnByDisplayName: null, reason: "가족 일정이 생겼어요" });
    // Every operator who reads participants hears of it, the event owner included.
    expect(pageOf(EVENT, OWNER, null, 30).items.map((item) => item.kind)).toContain("APPLICATION_CANCELLED");
    server.events.removeAllListeners();
  });

  it("sends no reason when none is written", async () => {
    applied();
    const sent: unknown[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST" && request.url.endsWith("/participant/application/withdraw")) {
        void request.clone().json().then((body) => sent.push(body));
      }
    });
    openApp();
    fireEvent.click(await within(await screen.findByRole("region", { name: "내 신청" })).findByRole("button", { name: "신청 취소" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "신청 취소하기" }));
    expect(await screen.findByRole("heading", { name: "신청을 취소했어요" })).toBeInTheDocument();
    expect(sent).toEqual([{}]);
    server.events.removeAllListeners();
  });

  it("asks to talk to the organizers after the arrival check-in", async () => {
    const { participantId } = applied();
    seedCheckIn(EVENT, participantId);
    openApp();
    const card = await screen.findByRole("region", { name: "내 신청" });
    expect(await within(card).findByText("도착 체크인을 해서 신청 취소는 운영진에게 말해 주세요.")).toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "신청 취소" })).not.toBeInTheDocument();
    // Editing stays open.
    expect(within(card).getByRole("link", { name: "고치기" })).toBeInTheDocument();
  });

  it("turns the button into the closed note when edits closed meanwhile", async () => {
    const { formId } = applied();
    openApp();
    const card = await screen.findByRole("region", { name: "내 신청" });
    fireEvent.click(await within(card).findByRole("button", { name: "신청 취소" }));
    setAccepting(EVENT, formId, OWNER, { acceptingEdits: false });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "신청 취소하기" }));
    expect(await within(card).findByText(/지금은 신청을 고치거나 취소할 수 없어요/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "신청 취소" })).not.toBeInTheDocument();
    expect(withdrawnApplications(EVENT)).toHaveLength(0);
  });

  it("turns the button into the check-in note when checked in meanwhile", async () => {
    const { participantId } = applied();
    openApp();
    const card = await screen.findByRole("region", { name: "내 신청" });
    fireEvent.click(await within(card).findByRole("button", { name: "신청 취소" }));
    seedCheckIn(EVENT, participantId);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "신청 취소하기" }));
    expect(await within(card).findByText("도착 체크인을 해서 신청 취소는 운영진에게 말해 주세요.")).toBeInTheDocument();
    expect(withdrawnApplications(EVENT)).toHaveLength(0);
  });

  it("logs out to the sign-in screen", async () => {
    applied();
    openApp();
    fireEvent.click(await screen.findByRole("button", { name: "로그아웃" }));
    expect(await screen.findByRole("heading", { name: "나갔어요" })).toBeInTheDocument();
  });
});
