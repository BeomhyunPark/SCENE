import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localUsers } from "../mocks/fixtures/seed";
import { problem } from "../mocks/problem";
import { server } from "../mocks/server";
import { operatorRequests } from "../mocks/operatorStore";

// Production build unless a test turns the prototypes on (#356).
const flags = vi.hoisted(() => ({ prototypes: false }));
vi.mock("../prototypeScreens", () => ({ prototypeScreensEnabled: () => flags.prototypes }));

const OWNER = localUsers[0].userId;
const STAFF = localUsers[2].userId;
const GUEST = localUsers[3].userId; // no organization

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function fill(values: { name: string; region: string; contactPhone: string; leaderName: string }) {
  fireEvent.change(screen.getByRole("textbox", { name: "교회·단체명" }), { target: { value: values.name } });
  fireEvent.change(screen.getByRole("textbox", { name: "지역" }), { target: { value: values.region } });
  fireEvent.change(screen.getByRole("textbox", { name: "대표 연락처" }), { target: { value: values.contactPhone } });
  fireEvent.change(screen.getByRole("textbox", { name: "대표자 또는 담당 목회자 성명" }), {
    target: { value: values.leaderName },
  });
}

const SAEBIT = { name: " 새빛교회 ", region: "서울 강남구", contactPhone: "02-123-4567", leaderName: "김목사" };

describe("organization registration (DEC-097, #584)", () => {
  it("sends a signed-out visitor to login first", async () => {
    flags.prototypes = false;
    renderAt("/register-organization");
    expect(await screen.findByRole("heading", { name: "SCENE 시작하기" })).toBeInTheDocument();
  });

  it("lets someone without an organization create one and opens its event screen", async () => {
    flags.prototypes = false;
    await login({ userId: GUEST, email: "guest@example.com" });
    renderAt("/register-organization");

    expect(await screen.findByRole("textbox", { name: "교회·단체명" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "새 교회·단체 등록" })).toBeInTheDocument();
    expect(screen.getByText("조직을 만들면 이 계정이 대표 관리자가 돼요.")).toBeInTheDocument();
    // No sample duplicate hint or join request in a production build.
    expect(screen.queryByText("사랑교회")).toBeNull();
    expect(screen.queryByText("이미 등록된 교회일 수 있어요")).toBeNull();
    expect(screen.queryByRole("button", { name: /가입 요청/ })).toBeNull();

    const submit = screen.getByRole("button", { name: "교회·단체 만들기" });
    expect(submit).toBeDisabled();
    fill({ ...SAEBIT, leaderName: "  " });
    expect(submit).toBeDisabled();
    fill(SAEBIT);
    fireEvent.click(submit);

    const dialog = screen.getByRole("dialog", { name: "조직을 만들 권한이 있나요?" });
    expect(dialog).toHaveTextContent("새빛교회");
    expect(dialog).toHaveTextContent("SCENE은 따로 심사하지 않아요.");
    fireEvent.click(screen.getByRole("button", { name: "등록 화면으로" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(operatorRequests.some((request) => request.method === "POST")).toBe(false);

    fireEvent.click(submit);
    // The terms come first: the button waits for the one checkbox (V82).
    expect(screen.getByRole("button", { name: "권한이 있어요, 만들기" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "보기" })).toHaveAttribute("href", "/terms");
    fireEvent.click(screen.getByRole("checkbox", { name: "이용약관·개인정보 처리 위탁 동의 (필수)" }));
    fireEvent.click(screen.getByRole("button", { name: "권한이 있어요, 만들기" }));
    // One organization: the list has no "OO의 행사" title (#656); the account menu names it.
    expect(await screen.findByRole("heading", { level: 1, name: "행사" })).toBeInTheDocument();
    expect((await screen.findAllByRole("button", { name: /^계정과 조직: 새빛교회/ })).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "새 행사" })).toBeInTheDocument();
    const created = operatorRequests.find((request) => request.method === "POST" && request.url === "/api/v1/operator/spaces");
    expect(created?.body).toEqual({
      name: "새빛교회",
      region: "서울 강남구",
      contactPhone: "02-123-4567",
      leaderName: "김목사",
      authorityConfirmed: true,
      termsAgreed: true,
    });
  });

  it("sends an account that already owns an organization to its events instead of the form", async () => {
    flags.prototypes = false;
    await login({ userId: OWNER, email: "owner@example.com" });
    renderAt("/register-organization");
    expect(await screen.findByRole("heading", { level: 1, name: "행사" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "교회·단체명" })).toBeNull();
  });

  it("lets a member of another organization make their own from the account menu and moves there (DEC-172)", async () => {
    flags.prototypes = false;
    await login({ userId: STAFF, email: "staff@example.com" });
    renderAt("/events");
    fireEvent.click((await screen.findAllByRole("button", { name: /^계정과 조직: Local space/ }))[0]);
    fireEvent.click(screen.getByRole("menuitem", { name: "새 교회·단체 등록" }));
    expect(await screen.findByRole("textbox", { name: "교회·단체명" })).toBeInTheDocument();
    fill(SAEBIT);
    fireEvent.click(screen.getByRole("button", { name: "교회·단체 만들기" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "이용약관·개인정보 처리 위탁 동의 (필수)" }));
    fireEvent.click(screen.getByRole("button", { name: "권한이 있어요, 만들기" }));

    fireEvent.click((await screen.findAllByRole("button", { name: /^계정과 조직: 새빛교회/ }))[0]);
    expect(screen.getByRole("menuitemradio", { name: "새빛교회" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "Local space" })).toHaveAttribute("aria-checked", "false");
    // One of their own is the limit.
    expect(screen.queryByRole("menuitem", { name: "새 교회·단체 등록" })).toBeNull();
  });

  it("shows a member registration on the event list itself, and not once they own one (DEC-172)", async () => {
    flags.prototypes = false;
    await login({ userId: STAFF, email: "staff@example.com" });
    const view = renderAt("/events");
    const register = await screen.findByRole("link", { name: "새 교회·단체 등록" });
    expect(register).toHaveAttribute("href", "/register-organization");
    // Named as someone else's organization with my role, and kept apart from 내 조직.
    const title = screen.getByRole("heading", { level: 2, name: "Local space의 행사" });
    expect(title.parentElement).toHaveTextContent("멤버");
    expect(screen.getByRole("region", { name: "내 조직" })).toContainElement(register);
    view.unmount();
    await login({ userId: OWNER, email: "owner@example.com" });
    renderAt("/events");
    expect(await screen.findByRole("link", { name: "새 행사" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "새 교회·단체 등록" })).toBeNull();
  });

  it("says why creating failed and keeps the form", async () => {
    flags.prototypes = false;
    server.use(http.post("/api/v1/operator/spaces", () => problem(409, "CONFLICT")));
    await login({ userId: GUEST, email: "guest@example.com" });
    renderAt("/register-organization");
    await screen.findByRole("textbox", { name: "교회·단체명" });
    fill(SAEBIT);
    fireEvent.click(screen.getByRole("button", { name: "교회·단체 만들기" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "이용약관·개인정보 처리 위탁 동의 (필수)" }));
    fireEvent.click(screen.getByRole("button", { name: "권한이 있어요, 만들기" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("이미 대표 관리자인 조직이 있어 새로 만들 수 없어요.");
    expect(screen.getByRole("heading", { name: "새 교회·단체 등록" })).toBeInTheDocument();
  });

  it("needs a verified email", async () => {
    flags.prototypes = false;
    await login({ userId: GUEST });
    renderAt("/register-organization");
    await screen.findByRole("textbox", { name: "교회·단체명" });
    fill(SAEBIT);
    fireEvent.click(screen.getByRole("button", { name: "교회·단체 만들기" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "이용약관·개인정보 처리 위탁 동의 (필수)" }));
    fireEvent.click(screen.getByRole("button", { name: "권한이 있어요, 만들기" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Google에서 인증한 이메일로 다시 로그인해 주세요.");
  });

  it("offers registration from the empty event screen", async () => {
    flags.prototypes = false;
    await login({ userId: GUEST, email: "guest@example.com" });
    renderAt("/events");
    expect(await screen.findByText("아직 들어간 조직이 없어요")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "새 교회·단체 등록" }));
    expect(await screen.findByRole("heading", { name: "새 교회·단체 등록" })).toBeInTheDocument();
  });

  it("offers registration from the invitation notice, but not to a member", async () => {
    flags.prototypes = false;
    renderAt("/find-organization");
    expect(screen.getByRole("heading", { name: "초대 링크로 들어와 주세요" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "새 교회·단체 등록" })).toBeInTheDocument();
  });

  it("hides registration on the invitation notice from someone who already belongs to an organization", async () => {
    flags.prototypes = false;
    await login({ userId: OWNER, email: "owner@example.com" });
    renderAt("/find-organization");
    expect(screen.getByRole("heading", { name: "초대 링크로 들어와 주세요" })).toBeInTheDocument();
    await waitFor(() => expect(operatorRequests.length + 1).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("link", { name: "새 교회·단체 등록" })).toBeNull();
    expect(screen.getByRole("link", { name: "행사 화면으로" })).toBeInTheDocument();
  });

  it("keeps the sample duplicate hint and join request to development builds", async () => {
    flags.prototypes = true;
    await login({ userId: GUEST, email: "guest@example.com" });
    renderAt("/register-organization");
    await screen.findByRole("textbox", { name: "교회·단체명" });
    expect(screen.getByText("이미 등록된 교회일 수 있어요")).toBeInTheDocument();
    expect(screen.getByText("사랑교회")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "가입 요청" }));
    expect(screen.getByRole("dialog", { name: "이 교회·단체에 가입을 요청할까요?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    fill(SAEBIT);
    expect(screen.queryByText("사랑교회")).toBeNull();
    flags.prototypes = false;
  });
});

describe("organization information on settings (DEC-097)", () => {
  it("lets the OWNER fill and change the four values in one place", async () => {
    await login({ userId: OWNER, email: "owner@example.com" });
    renderAt("/organization");
    expect(await screen.findByRole("heading", { name: "조직 정보" })).toBeInTheDocument();
    const name = await screen.findByRole("textbox", { name: "교회·단체명" });
    expect(name).toHaveValue("Local space");
    // The seed space predates DEC-097, like the bootstrap space: the other three start empty.
    expect(screen.getByRole("textbox", { name: "지역" })).toHaveValue("");
    const save = screen.getByRole("button", { name: "저장" });
    expect(save).toBeDisabled();
    fill({ name: "Local space", region: "서울", contactPhone: "02-000-0000", leaderName: "박목사" });
    fireEvent.change(name, { target: { value: "새 이름 교회" } });
    fireEvent.click(save);
    expect(await screen.findByText("저장했어요.")).toBeInTheDocument();
    const put = operatorRequests.find((request) => request.method === "PUT");
    expect(put?.body).toEqual({ name: "새 이름 교회", region: "서울", contactPhone: "02-000-0000", leaderName: "박목사" });
    // The new name is the organization name everywhere: the settings frame reads the same list.
    renderAt("/events");
    // One organization: the list has no "OO의 행사" title (#656); the account menu names it.
    expect(await screen.findByRole("heading", { level: 1, name: "행사" })).toBeInTheDocument();
    expect((await screen.findAllByRole("button", { name: /^계정과 조직: 새 이름 교회/ })).length).toBeGreaterThan(0);
  });

  it("shows a member who is not the OWNER only what they already receive, never the OWNER's form (#625)", async () => {
    await login({ userId: STAFF, email: "staff@example.com" });
    renderAt("/organization");
    expect(await screen.findByRole("heading", { name: "조직에서 나가기" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "조직 정보" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(operatorRequests.some((request) => request.url.endsWith("/profile"))).toBe(false);
  });
});

const COLLAB_EVENT = {
  eventId: "00000000-0000-4000-8000-0000000005a4",
  name: "연합 수련회",
  lifecycleStatus: "DRAFT",
  startDate: null,
  endDate: null,
  place: null,
  eventType: null,
  spaceId: "00000000-0000-4000-8000-0000000005a5",
  spaceName: "이웃교회",
  eventRole: "STAFF",
  spaceMember: false,
};

describe("contact number format (DEC-097, #584)", () => {
  it("says under the field when the contact is not a Korean phone number, and saves the hyphenated form", async () => {
    flags.prototypes = false;
    await login({ userId: GUEST, email: "guest@example.com" });
    renderAt("/register-organization");
    const phone = await screen.findByRole("textbox", { name: "대표 연락처" });
    fill({ ...SAEBIT, contactPhone: "1234" });
    expect(screen.queryByText("전화번호 형식을 확인해 주세요. 예: 010-1234-5678")).toBeNull();
    fireEvent.blur(phone);
    expect(screen.getByText("전화번호 형식을 확인해 주세요. 예: 010-1234-5678")).toBeInTheDocument();
    expect(phone).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(screen.getByRole("button", { name: "교회·단체 만들기" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.change(phone, { target: { value: "02 123 4567" } });
    expect(screen.queryByText("전화번호 형식을 확인해 주세요. 예: 010-1234-5678")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "교회·단체 만들기" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "이용약관·개인정보 처리 위탁 동의 (필수)" }));
    fireEvent.click(screen.getByRole("button", { name: "권한이 있어요, 만들기" }));
    // One organization: the list has no "OO의 행사" title (#656); the account menu names it.
    expect(await screen.findByRole("heading", { level: 1, name: "행사" })).toBeInTheDocument();
    expect((await screen.findAllByRole("button", { name: /^계정과 조직: 새빛교회/ })).length).toBeGreaterThan(0);
    renderAt("/organization");
    expect(await screen.findByRole("textbox", { name: "대표 연락처" })).toHaveValue("02-123-4567");
  });

  it("shows the same line when the server refuses the number", async () => {
    flags.prototypes = false;
    server.use(
      http.post("/api/v1/operator/spaces", () => problem(400, "VALIDATION_FAILED", { errors: [{ field: "contactPhone" }] })),
    );
    await login({ userId: GUEST, email: "guest@example.com" });
    renderAt("/register-organization");
    await screen.findByRole("textbox", { name: "교회·단체명" });
    fill(SAEBIT);
    fireEvent.click(screen.getByRole("button", { name: "교회·단체 만들기" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "이용약관·개인정보 처리 위탁 동의 (필수)" }));
    fireEvent.click(screen.getByRole("button", { name: "권한이 있어요, 만들기" }));
    expect(await screen.findByText("전화번호 형식을 확인해 주세요. 예: 010-1234-5678")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("checks the number on organization settings too", async () => {
    await login({ userId: OWNER, email: "owner@example.com" });
    renderAt("/organization");
    await screen.findByRole("textbox", { name: "교회·단체명" });
    fill({ name: "Local space", region: "서울", contactPhone: "02-12-34", leaderName: "박목사" });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(screen.getByText("전화번호 형식을 확인해 주세요. 예: 010-1234-5678")).toBeInTheDocument();
    expect(operatorRequests.some((request) => request.method === "PUT")).toBe(false);
    fireEvent.change(screen.getByRole("textbox", { name: "대표 연락처" }), { target: { value: "01012345678" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("저장했어요.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "대표 연락처" })).toHaveValue("010-1234-5678");
  });
});

describe("registration for a collaborator without an organization (DEC-097)", () => {
  it("offers registration under 내 조직, below 협력 중인 행사", async () => {
    flags.prototypes = false;
    server.use(
      http.get("/api/v1/operator/events", () =>
        HttpResponse.json({ items: [COLLAB_EVENT], page: { number: 0, size: 100, totalItems: 1, totalPages: 1 } }),
      ),
    );
    await login({ userId: GUEST, email: "guest@example.com" });
    renderAt("/events");
    expect(await screen.findByRole("heading", { name: "협력 중인 행사" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /연합 수련회/ })).toBeInTheDocument();
    const register = screen.getByRole("link", { name: "새 교회·단체 등록" });
    expect(register).toHaveAttribute("href", "/register-organization");
    fireEvent.click(register);
    expect(await screen.findByRole("textbox", { name: "교회·단체명" })).toBeInTheDocument();
  });

  it("does not offer it to a member who also helps on another organization's event", async () => {
    flags.prototypes = false;
    server.use(
      http.get("/api/v1/operator/events", () =>
        HttpResponse.json({ items: [COLLAB_EVENT], page: { number: 0, size: 100, totalItems: 1, totalPages: 1 } }),
      ),
    );
    await login({ userId: OWNER, email: "owner@example.com" });
    renderAt("/events");
    expect(await screen.findByRole("heading", { name: "협력 중인 행사" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "새 교회·단체 등록" })).toBeNull();
    expect(screen.queryByRole("link", { name: "새 교회·단체 등록" })).toBeNull();
  });
});
