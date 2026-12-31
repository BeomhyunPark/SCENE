import type { FormField } from "../api/forms";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { http } from "msw";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../api/queryClient";
import { createEvent } from "../api/events";
import { turnOnFeature } from "../api/eventFeatures";
import { addField, createForm, getForm, listForms, putSetup, setAccepting } from "../api/forms";
import { initialSetup } from "./formBuilder/setupStart";
import { markSubmitted, setAccepting as storeSetAccepting, setStoredPeriod } from "../mocks/formStore";
import { login } from "../api/session";
import { localEvent, localSpace, localUsers } from "../mocks/fixtures/seed";
import { revokePermissions } from "../mocks/taskStore";
import { eventById, setLifecycle } from "../mocks/operatorStore";
import { eventDays } from "./eventDays";
import { operatorRequests } from "../mocks/operatorStore";
import { problem } from "../mocks/problem";
import { server } from "../mocks/server";
import { EventRegistrationSetup } from "./EventRegistrationSetup";
import { chooseOption, chooseOptionByLabel, optionLabels } from "../test/select";
import { fillDateTime } from "../test/dateTime";

function renderSetup(eventId: string = localEvent.eventId) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[`/events/${eventId}/participants/setup`]}>
        <Routes>
          <Route path="/events/:eventId/participants/setup" element={<EventRegistrationSetup />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The question list. The preview beside it repeats the same labels, so label checks look here. */
async function questionList() {
  return within(await screen.findByRole("region", { name: "질문" }, { timeout: 4000 }));
}

/** The setup sits behind the list's 설정 in the right panel (#1253, #1330). */
function openSetup() {
  fireEvent.click(screen.getByRole("button", { name: "신청서 설정" }));
}

/** 신청서 만들기, then the example already picked or the one named (#1385). */
async function startForm(example?: string) {
  fireEvent.click(await screen.findByRole("button", { name: "신청서 만들기" }, { timeout: 4000 }));
  if (example) fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^${example}`) }));
  fireEvent.click(await screen.findByRole("button", { name: "확인" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "신청서 예시" })).not.toBeInTheDocument(), { timeout: 4000 });
}

/** Opens the setup panel unless it is open already (a form not set up yet opens on it). */
async function ensureSetup() {
  const open = await screen.findByRole("button", { name: "신청서 설정" }, { timeout: 4000 });
  if (!screen.queryByRole("button", { name: /^(질문 만들기|설정 저장)$/ })) fireEvent.click(open);
}

/**
 * Leaves the setup for the preview. 신청서 만들기 made the questions already (DEC-146), so there is
 * something to save only when the case changed the card.
 */
async function finishSetup() {
  const save = await screen.findByRole("button", { name: /^(질문 만들기|설정 저장)$/ }, { timeout: 4000 });
  fireEvent.click((save as HTMLButtonElement).disabled ? screen.getByRole("button", { name: "미리보기" }) : save);
}

/** A form whose questions are made: 신청 열기 asks for them first otherwise (DEC-146). */
async function createSetForm(eventId: string) {
  const event = eventById(eventId)!;
  const form = await createForm(eventId);
  return putSetup(eventId, form.formId, initialSetup(null, eventDays(event).length, { eventType: event.eventType, features: new Set() }));
}

/** The preview, read afresh: it leaves the right panel while an editor is open. */
function previewRegion() {
  return within(screen.getByRole("region", { name: "참가자 화면 미리보기" }));
}

async function waitForField(label: string) {
  let found: FormField | undefined;
  await waitFor(async () => {
    const page = await listForms(localEvent.eventId, { page: 0, size: 50 });
    const detail = await getForm(localEvent.eventId, page.items[0].formId);
    found = detail.fields.find((field) => field.label === label);
    expect(found).toBeDefined();
  });
  return found!;
}

describe("event registration setup", () => {
  it("opens 행사 설정 from the header button (#483)", async () => {
    await login({ userId: localUsers[0].userId });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/participants/setup`]}>
          <Routes>
            <Route path="/events/:eventId/participants/setup" element={<EventRegistrationSetup />} />
            <Route path="/events/:eventId/settings" element={<p>설정 화면</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await waitFor(() => within(screen.getByRole("main")).getByRole("link", { name: "행사 설정" }), { timeout: 4000 }));
    expect(await screen.findByText("설정 화면")).toBeInTheDocument();
  });

  it("creates a form and shows the system fields", async () => {
    // The seed event has dates (#907), so this case takes them off.
    Object.assign(eventById(localEvent.eventId)!, { startDate: null, endDate: null });
    await login({ userId: localUsers[0].userId });
    renderSetup();
    fireEvent.click(await screen.findByRole("button", { name: "신청서 만들기" }, { timeout: 4000 }));
    const list = await questionList();
    expect(await list.findByText("이름")).toBeInTheDocument();
    expect(list.getByText("전화")).toBeInTheDocument();
    expect(list.getByText("또래")).toBeInTheDocument();
    // One line per question in one list (#1253, #1330).
    expect(list.getAllByRole("listitem")).toHaveLength(3);
    expect(list.getAllByText("필수")).toHaveLength(3);
    // A form not set up yet opens on its setup. The event has no dates here, so the card explains why it cannot generate questions.
    expect(screen.getByText(/이 행사에는 날짜가 없어서 자동 설정을 쓸 수 없어요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "미리보기" }));
    expect(screen.getByRole("region", { name: "참가자 화면 미리보기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "직접 질문 추가" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /삭제$/ })).not.toBeInTheDocument();
    // No 신청 기간 card that only said "준비 중" (#498): the state above says where applications stand.
    expect(screen.queryByText("준비 중")).not.toBeInTheDocument();
    expect(screen.getByText("설정 중")).toBeInTheDocument();
    // 위로 is disabled on the first question and 아래로 on the last, so every row keeps the same places.
    expect(list.getByRole("button", { name: "이름 위로" })).toBeDisabled();
    expect(list.getByRole("button", { name: "이름 아래로" })).toBeEnabled();
    expect(list.getByRole("button", { name: "또래 위로" })).toBeEnabled();
    expect(list.getByRole("button", { name: "또래 아래로" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "완료 안내" }));
    expect(screen.getByRole("textbox", { name: "완료 안내 문구" })).toHaveValue("");
    const listed = operatorRequests.find((request) => request.method === "GET" && request.url.includes("/forms?"));
    expect(listed?.url).not.toContain("sort");
    const created = operatorRequests.find((request) => request.method === "POST" && request.url.endsWith("/forms"));
    expect(created?.body).toEqual({});
  });

  it("adds several typed questions, with a privacy warning on the label", async () => {
    // Without dates the form starts with the base questions alone.
    Object.assign(eventById(localEvent.eventId)!, { startDate: null, endDate: null });
    await login({ userId: localUsers[0].userId });
    renderSetup();
    fireEvent.click(await screen.findByRole("button", { name: "신청서 만들기" }, { timeout: 4000 }));

    fireEvent.click(await screen.findByRole("button", { name: "직접 질문 추가" }));
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "주민번호 뒷자리" } });
    expect(await screen.findByRole("status", {}, { timeout: 2000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "질문 추가" }));
    const list = await questionList();
    expect(await list.findByText("주민번호 뒷자리")).toBeInTheDocument();
    const first = operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/fields"));
    expect(first.at(-1)?.body).toMatchObject({ label: "주민번호 뒷자리", answerType: "SHORT_TEXT", required: false });

    fireEvent.click(screen.getByRole("button", { name: "직접 질문 추가" }));
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "참석 방식" } });
    chooseOption(screen.getByRole("combobox", { name: "답변 유형" }), "SINGLE_CHOICE");
    fireEvent.click(screen.getByRole("checkbox", { name: "필수" }));
    fireEvent.change(screen.getByRole("textbox", { name: "보기 1" }), { target: { value: "전체" } });
    fireEvent.change(screen.getByRole("textbox", { name: "보기 2" }), { target: { value: "부분" } });
    fireEvent.click(screen.getByRole("button", { name: "질문 추가" }));
    expect(await list.findByText("참석 방식")).toBeInTheDocument();
    expect(list.getByText("단수선택")).toBeInTheDocument();
    expect(list.getAllByRole("listitem")).toHaveLength(5);
    // The preview shows the new question the way a participant gets it.
    expect(within(screen.getByRole("region", { name: "참가자 화면 미리보기" })).getByText("부분")).toBeInTheDocument();
    const second = operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/fields"));
    expect(second.at(-1)?.body).toMatchObject({
      label: "참석 방식",
      answerType: "SINGLE_CHOICE",
      required: true,
      config: { options: [{ label: "전체" }, { label: "부분" }], allowOther: false, display: "LIST" },
    });

    // Any question moves past any other in the one list (#1330): an own question up among the base ones, a base one down past it.
    fireEvent.click(list.getByRole("button", { name: "주민번호 뒷자리 위로" }));
    await waitFor(() => expect(list.getAllByRole("listitem")[2]).toHaveTextContent("주민번호 뒷자리"));
    await waitFor(() => expect(list.getByRole("button", { name: "또래 아래로" })).toBeEnabled());
    fireEvent.click(list.getByRole("button", { name: "또래 아래로" }));
    await waitFor(() => expect(list.getAllByRole("listitem")[4]).toHaveTextContent("또래"));
  });

  it("checks a choice question needs an option before saving", async () => {
    await login({ userId: localUsers[0].userId });
    renderSetup();
    await startForm();
    fireEvent.click(await screen.findByRole("button", { name: "직접 질문 추가" }));
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "티셔츠" } });
    chooseOption(screen.getByRole("combobox", { name: "답변 유형" }), "DROPDOWN");
    fireEvent.click(screen.getByRole("button", { name: "질문 추가" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("보기를 하나 이상 써 주세요.");
    expect(operatorRequests.some((request) => request.method === "POST" && request.url.endsWith("/fields"))).toBe(
      false,
    );
  });

  it("clears the question length message as soon as the question is written (#526)", async () => {
    await login({ userId: localUsers[0].userId });
    renderSetup();
    await startForm();
    fireEvent.click(await screen.findByRole("button", { name: "직접 질문 추가" }));
    fireEvent.click(screen.getByRole("button", { name: "질문 추가" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("질문을 1–200자로 써 주세요.");
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "티셔츠 크기" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "질문" })).toHaveAttribute("aria-invalid", "false");
  });

  it("clears the wording length message as soon as the question is written (#526)", async () => {
    await login({ userId: localUsers[0].userId });
    renderSetup();
    await startForm();
    const list = await questionList();
    fireEvent.click(await list.findByRole("button", { name: "전화 수정" }));
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "문구 저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("질문을 1–200자로 써 주세요.");
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "연락처" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("adds a conditional question and edits, moves, and deletes questions", async () => {
    await login({ userId: localUsers[0].userId });
    renderSetup();
    await startForm();
    fireEvent.click(await screen.findByRole("button", { name: "직접 질문 추가" }));
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "자차로 오나요?" } });
    chooseOption(screen.getByRole("combobox", { name: "답변 유형" }), "YES_NO");
    fireEvent.click(screen.getByRole("button", { name: "질문 추가" }));
    const list = await questionList();
    expect(await list.findByText("자차로 오나요?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "직접 질문 추가" }));
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "몇 명 태울 수 있나요?" } });
    chooseOption(screen.getByRole("combobox", { name: "답변 유형" }), "NUMBER");
    const carId = (await waitForField("자차로 오나요?")).fieldId;
    chooseOption(screen.getByRole("combobox", { name: "조건 질문" }), carId);
    fireEvent.click(screen.getByRole("button", { name: "질문 추가" }));
    expect(await list.findByTitle("'자차로 오나요?'에 예일 때 보여요")).toHaveTextContent("예");
    const posted = operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/fields"));
    expect(posted.at(-1)?.body).toMatchObject({ showWhen: { fieldId: carId, equals: true } });

    fireEvent.click(screen.getByRole("button", { name: "몇 명 태울 수 있나요? 위로" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("앞에 있는 선택형");

    fireEvent.click(screen.getByRole("button", { name: "자차로 오나요? 수정" }));
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "자가용으로 오나요?" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await list.findByText("자가용으로 오나요?")).toBeInTheDocument();

    // 삭제 sits in the question's editor (#1253).
    fireEvent.click(screen.getByRole("button", { name: "자가용으로 오나요? 수정" }));
    fireEvent.click(screen.getByRole("button", { name: "자가용으로 오나요? 삭제" }));
    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("다른 질문이 표시 조건으로");

    fireEvent.click(screen.getByRole("button", { name: "몇 명 태울 수 있나요? 수정" }));
    fireEvent.click(screen.getByRole("button", { name: "몇 명 태울 수 있나요? 삭제" }));
    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(list.queryByText("몇 명 태울 수 있나요?")).not.toBeInTheDocument());
  });

  it("adds follow-up questions under an option and keeps them in the order of the options", async () => {
    await login({ userId: localUsers[0].userId });
    renderSetup();
    await startForm();
    fireEvent.click(await screen.findByRole("button", { name: "직접 질문 추가" }));
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "직책" } });
    chooseOption(screen.getByRole("combobox", { name: "답변 유형" }), "SINGLE_CHOICE");
    expect(screen.getByRole("button", { name: "보기 1 이어질 질문 추가" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "보기 1" }), { target: { value: "셀리더" } });
    fireEvent.change(screen.getByRole("textbox", { name: "보기 2" }), { target: { value: "엘더" } });

    // 엘더 first, 셀리더 after: the question itself is saved on the way.
    for (const [option, label] of [
      ["엘더", "담당 셀"],
      ["셀리더", "셀원 수"],
    ]) {
      fireEvent.click(await screen.findByRole("button", { name: `${option} 이어질 질문 추가` }));
      expect(await screen.findByRole("heading", { name: `${option} › 새 질문` })).toBeInTheDocument();
      fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: label } });
      fireEvent.click(screen.getByRole("button", { name: "질문 추가" }));
      expect(await screen.findByRole("list", { name: `${option} 다음 질문` })).toHaveTextContent(label);
    }

    const list = await questionList();
    await waitFor(() => {
      const names = list.getAllByRole("button", { name: / 수정$/ }).map((button) => button.getAttribute("aria-label"));
      const at = names.indexOf("직책 수정");
      expect(names.slice(at, at + 3)).toEqual(["직책 수정", "셀원 수 수정", "담당 셀 수정"]);
    });
    expect(list.getByTitle("'직책'이 셀리더일 때 보여요")).toHaveTextContent("셀리더");
    const role = await waitForField("직책");
    const cell = await waitForField("셀원 수");
    expect(cell.showWhen).toEqual({ fieldId: role.fieldId, optionIds: [role.config.options![0].optionId] });

    fireEvent.click(screen.getByRole("button", { name: "셀리더 이어질 질문 추가" }));
    fireEvent.click(await screen.findByRole("button", { name: "취소" }));
    expect(await screen.findByRole("heading", { name: "직책" })).toBeInTheDocument();
  });

  describe("순서도 (DEC-173)", () => {
    /** 직책 with 셀리더 → 셀원 수 and 엘더 → 담당 셀, then the 순서도. */
    async function openFlow(after?: (formId: string) => void) {
      await login({ userId: localUsers[0].userId });
      const { formId } = await createSetForm(localEvent.eventId);
      const label = (name: string) => ({ label: name, answerType: "SHORT_TEXT" as const });
      const made = await addField(localEvent.eventId, formId, {
        label: "직책",
        answerType: "SINGLE_CHOICE",
        config: { options: [{ label: "셀리더" }, { label: "엘더" }] },
      });
      const role = made.fields.find((field) => field.label === "직책")!;
      const [leader, elder] = role.config.options!.map((option) => ({ fieldId: role.fieldId, optionIds: [option.optionId] }));
      await addField(localEvent.eventId, formId, { ...label("셀원 수"), showWhen: leader });
      await addField(localEvent.eventId, formId, { ...label("담당 셀"), showWhen: elder });
      after?.(formId);
      renderSetup();
      fireEvent.click(await screen.findByRole("button", { name: "순서도" }, { timeout: 4000 }));
      return { formId, leader, elder };
    }

    const card = (name: string, at = 0) => screen.getAllByRole("region", { name })[at];
    const rows = (name: string, at = 0) =>
      within(card(name, at))
        .queryAllByRole("button", { name: / 수정$/ })
        .map((button) => button.getAttribute("aria-label")!.replace(/ 수정$/, ""));

    /** Drags to the top of a card's questions. jsdom has no layout, so the chart's own places are the page's. */
    function drag(label: string, to: HTMLElement) {
      const row = screen.getByRole("button", { name: `${label} 수정` });
      const [x, y] = [parseFloat(to.style.left) + 30, parseFloat(to.style.top) + 46];
      fireEvent.pointerDown(row, { button: 0, pointerId: 1, clientX: 1, clientY: 1 });
      fireEvent.pointerMove(row, { pointerId: 1, clientX: x, clientY: y });
      fireEvent.pointerUp(row, { pointerId: 1, clientX: x, clientY: y });
      fireEvent.click(row);
    }

    it("shows a card for each answer, adds a question in place and folds a card", async () => {
      const { elder } = await openFlow();
      expect(rows("셀리더")).toEqual(["셀원 수"]);
      expect(rows("엘더")).toEqual(["담당 셀"]);
      expect(screen.queryByRole("region", { name: "참가자 화면 미리보기" })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "엘더 질문 추가" }));
      expect(await screen.findByRole("heading", { name: "엘더 › 새 질문" })).toBeInTheDocument();
      fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "모임 요일" } });
      fireEvent.click(screen.getByRole("button", { name: "질문 추가" }));
      await waitFor(() => expect(rows("엘더")).toEqual(["담당 셀", "모임 요일"]));
      expect((await waitForField("모임 요일")).showWhen).toEqual(elder);

      fireEvent.click(screen.getByRole("button", { name: "엘더 질문 2개 접기" }));
      expect(rows("엘더")).toEqual([]);
      expect(rows("셀리더")).toEqual(["셀원 수"]);
      fireEvent.click(screen.getByRole("button", { name: "엘더 질문 2개 펼치기" }));
      expect(rows("엘더")).toEqual(["담당 셀", "모임 요일"]);

      fireEvent.click(screen.getByRole("button", { name: "목록" }));
      expect(screen.getByRole("switch", { name: "모임 요일 사용" })).toBeInTheDocument();
    });

    it("moves a dragged question to another answer, and keeps 이름 with everyone", async () => {
      const { leader } = await openFlow();
      drag("담당 셀", card("셀리더"));
      expect(rows("셀리더")).toEqual(["담당 셀", "셀원 수"]);
      await waitFor(async () => expect((await waitForField("담당 셀")).showWhen).toEqual(leader));
      // The click that ends a drag does not open the question.
      expect(screen.queryByRole("textbox", { name: "질문" })).not.toBeInTheDocument();

      await waitFor(() => expect(screen.getByRole("button", { name: "엘더 질문 추가" })).toBeEnabled());
      const mark = operatorRequests.length;
      drag("이름", card("셀리더"));
      expect(rows("셀리더")).toEqual(["담당 셀", "셀원 수"]);
      expect(operatorRequests.slice(mark).filter((request) => request.method !== "GET")).toEqual([]);
    });

    it("puts a question back when the move is refused", async () => {
      await openFlow();
      server.use(http.put("*/forms/:formId/fields/order", () => problem(409, "FORM_LOCKED")));
      server.use(http.patch("*/forms/:formId/fields/:fieldId", () => problem(409, "FIELD_LOCKED")));
      drag("담당 셀", card("셀리더"));
      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(rows("셀리더")).toEqual(["셀원 수"]);
      expect(rows("엘더")).toEqual(["담당 셀"]);
    });

    it("moves nothing to another answer once applications arrived", async () => {
      await openFlow((formId) => markSubmitted(localEvent.eventId, formId));
      drag("담당 셀", card("셀리더"));
      expect(rows("셀리더")).toEqual(["셀원 수"]);
      expect(rows("엘더")).toEqual(["담당 셀"]);
    });
  });

  it("offers hiding instead of deleting once applications arrive", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createForm(localEvent.eventId);
    await addField(localEvent.eventId, created.formId, {
      label: "식사",
      answerType: "MULTI_CHOICE",
      config: { options: [{ label: "점심" }, { label: "저녁" }] },
    });
    markSubmitted(localEvent.eventId, created.formId);
    renderSetup();
    expect(await screen.findByText(/신청이 들어와서/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "식사 삭제" })).not.toBeInTheDocument();
    const use = screen.getByRole("switch", { name: "식사 사용" });
    expect(use).toBeChecked();
    fireEvent.click(use);
    expect(await screen.findByText("숨김")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "식사 사용" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "식사 수정" }));
    expect(screen.getByRole("combobox", { name: "답변 유형" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "보기 1 설정" }));
    expect(screen.getByRole("button", { name: "보기 1 지우기" })).toBeDisabled();
  });

  it("writes the completion notice as plain text, previews it, and edits it after applications arrive", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createForm(localEvent.eventId);
    markSubmitted(localEvent.eventId, created.formId);
    renderSetup();
    fireEvent.click(await screen.findByRole("button", { name: "완료 안내" }, { timeout: 4000 }));
    const box = await screen.findByRole("textbox", { name: "완료 안내 문구" });
    const save = screen.getByRole("button", { name: "안내 저장" });
    expect(save).toBeDisabled();
    const preview = within(screen.getByRole("region", { name: "참가자 화면 미리보기" }));
    expect(preview.getByText("완료 안내를 쓰면 여기에 보여요.")).toBeInTheDocument();

    const text = "참가비 3만원\n신한 110-000 <b>홍길동</b>\nhttps://example.com/pay";
    fireEvent.change(box, { target: { value: `  ${text}  ` } });
    // The preview follows the draft and shows tags as typed.
    const shown = preview.getByText(/참가비 3만원/);
    expect(shown.textContent).toBe(text);
    expect(shown.querySelector("b")).toBeNull();
    fireEvent.click(save);
    expect(await screen.findByText("저장했어요.")).toBeInTheDocument();
    const put = operatorRequests.filter((request) => request.method === "PUT" && request.url.endsWith("/completion-notice"));
    expect(put.at(-1)?.body).toEqual({ completionNotice: `  ${text}  ` });
    expect((await getForm(localEvent.eventId, created.formId)).completionNotice).toBe(text);
    expect(box).toHaveValue(text);

    fireEvent.change(box, { target: { value: "가".repeat(1001) } });
    expect(screen.getByText("1001/1000자")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("1000자까지 쓸 수 있어요.");
    expect(save).toBeDisabled();

    fireEvent.change(box, { target: { value: "   " } });
    fireEvent.click(save);
    expect(await screen.findByText("안내를 비웠어요.")).toBeInTheDocument();
    expect(put.length).toBeGreaterThan(0);
    expect(operatorRequests.filter((request) => request.url.endsWith("/completion-notice")).at(-1)?.body).toEqual({
      completionNotice: null,
    });
    expect((await getForm(localEvent.eventId, created.formId)).completionNotice).toBeNull();
  });

  it("writes the start notice above the preview and the completion notice below it, bringing each into view (#1374)", async () => {
    const scroll = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    try {
      await login({ userId: localUsers[0].userId });
      const created = await createForm(localEvent.eventId);
      renderSetup();
      const start = await screen.findByRole("button", { name: "시작 안내" }, { timeout: 4000 });
      const done = screen.getByRole("button", { name: "완료 안내" });
      expect(start.compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

      fireEvent.click(start);
      const startBox = await screen.findByRole("textbox", { name: "시작 안내 문구" });
      const preview = screen.getByRole("region", { name: "참가자 화면 미리보기" });
      expect(startBox.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(startBox).toHaveFocus();
      fireEvent.change(startBox, { target: { value: "회비 3만원" } });
      expect(within(preview).getByText("회비 3만원")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "안내 저장" }));
      expect(await screen.findByText("저장했어요.")).toBeInTheDocument();
      const saved = await getForm(localEvent.eventId, created.formId);
      expect(saved.startNotice).toBe("회비 3만원");
      expect(saved.completionNotice).toBeNull();

      scroll.mockClear();
      fireEvent.click(done);
      const doneBox = await screen.findByRole("textbox", { name: "완료 안내 문구" });
      expect(screen.queryByRole("textbox", { name: "시작 안내 문구" })).not.toBeInTheDocument();
      const shown = screen.getByRole("region", { name: "참가자 화면 미리보기" });
      expect(shown.compareDocumentPosition(doneBox) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(doneBox).toHaveFocus();
      expect(scroll).toHaveBeenCalledTimes(1);
      // Pressed again while open: back to the editor.
      fireEvent.click(done);
      expect(scroll).toHaveBeenCalledTimes(2);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("opens applications in a DRAFT event without starting it, then closes them (DEC-111)", async () => {
    await login({ userId: localUsers[0].userId });
    renderSetup();
    await startForm();
    expect(await screen.findByText("공개 전")).toBeInTheDocument();
    const mark = operatorRequests.length;
    fireEvent.click(await screen.findByRole("button", { name: "신청 열기" }));
    expect(await screen.findByText("신청이 들어오면 행사 기간을 바꿀 수 없어요.")).toBeInTheDocument();
    expect(screen.queryByText(/행사를 시작/)).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "신청 열기" }));
    expect(await screen.findByText("신청 받는 중")).toBeInTheDocument();
    // While open, the screen no longer asks to prepare the form or shows 설정 중 (#498).
    expect(screen.queryByText("참가 신청을 준비해 보세요.")).not.toBeInTheDocument();
    expect(screen.queryByText("설정 중")).not.toBeInTheDocument();
    expect(screen.queryByText("공개 전")).not.toBeInTheDocument();
    const writes = operatorRequests.slice(mark).filter((request) => request.method === "POST" || request.method === "PATCH");
    expect(writes.some((request) => request.url.endsWith("/activate"))).toBe(false);
    const accept = writes.find(
      (request) => request.method === "PATCH" && request.url.includes("/forms/") && !request.url.includes("/fields"),
    );
    expect(accept?.body).toEqual({ acceptingApplications: true });
    fireEvent.click(screen.getByRole("button", { name: "신청 닫기" }));
    expect(await screen.findByText("공개 전")).toBeInTheDocument();
  });

  it("explains when an ended event cannot open applications", async () => {
    await login({ userId: localUsers[0].userId });
    server.use(
      http.patch("/api/v1/operator/events/:eventId/forms/:formId", () =>
        problem(409, "INVALID_STATE_TRANSITION", { detail: "hidden from the screen" }),
      ),
    );
    renderSetup();
    await startForm();
    fireEvent.click(await screen.findByRole("button", { name: "신청 열기" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "신청 열기" }));
    expect(await screen.findByText("끝난 행사에서는 신청을 열 수 없어요.")).toBeInTheDocument();
    expect(screen.queryByText("hidden from the screen")).not.toBeInTheDocument();
  });

  it("never starts the event from 신청 열기 (DEC-111)", async () => {
    let activations = 0;
    server.use(
      http.post("/api/v1/operator/events/:eventId/activate", () => {
        activations += 1;
        return problem(409, "INVALID_STATE_TRANSITION", { reason: "BEFORE_START_DATE", startDate: "2060-03-01" });
      }),
    );
    await login({ userId: localUsers[0].userId });
    renderSetup();
    await startForm();
    fireEvent.click(await screen.findByRole("button", { name: "신청 열기" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "신청 열기" }));
    expect(await screen.findByText("신청 받는 중")).toBeInTheDocument();
    expect(activations).toBe(0);
  });

  it("hides the open button after the event has ended", async () => {
    setLifecycle(localEvent.eventId, "ENDED", 2);
    await login({ userId: localUsers[0].userId });
    await createForm(localEvent.eventId);
    renderSetup();
    expect(await (await questionList()).findByText("이름")).toBeInTheDocument();
    expect(screen.getByText("종료한 행사는 신청을 열 수 없어요.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "신청 열기" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "신청 닫기" })).not.toBeInTheDocument();
    // The server refuses question edits once ended (#802): the controls are gone, the questions stay.
    expect(screen.queryByRole("button", { name: "직접 질문 추가" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "이름 수정" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "이름 사용" })).not.toBeInTheDocument();
  });

  it("stays read-only without FORM_WRITE", async () => {
    await login({ userId: localUsers[0].userId });
    await createForm(localEvent.eventId);
    // MANAGER holds FORM_WRITE by default (DEC-079 Follow-up 2026-11-20); this one has a REVOKE.
    revokePermissions(localEvent.eventId, localUsers[1].userId, ["FORM_WRITE"]);
    await login({ userId: localUsers[1].userId });
    renderSetup();
    expect(await (await questionList()).findByText("이름")).toBeInTheDocument();
    await waitFor(() => {
      expect(operatorRequests.some((request) => request.url.includes("/permissions"))).toBe(true);
    });
    expect(screen.queryByRole("button", { name: "신청서 만들기" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "신청 열기" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "질문" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "질문 삭제" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /설정$/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "완료 안내" }));
    expect(screen.queryByRole("textbox", { name: "완료 안내 문구" })).not.toBeInTheDocument();
    expect(screen.getByText("아직 안내가 없어요.")).toBeInTheDocument();
  });
  it("shows a setting's explanation only while it is chosen, and group notes under 설명 (#498)", async () => {
    await login({ userId: localUsers[0].userId });
    const retreat = await createEvent(localSpace.spaceId, { name: "겨울 수련회", startDate: "2027-01-22", endDate: "2027-01-24" });
    renderSetup(retreat.eventId);
    await startForm();
    await ensureSetup();
    const partial = await screen.findByRole("checkbox", { name: /부분 참석 받기/ });
    expect(screen.getByText(/도착 칸과 출발 칸을 이어서 물어요/)).toBeInTheDocument();
    // #1328: a new card offers neither 집회만 받기 nor a choice of way.
    expect(screen.queryByRole("checkbox", { name: /집회만 받기/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /칸마다 고르기/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /그날은 모두 참석으로 집계/ })).not.toBeInTheDocument();
    fireEvent.click(partial);
    expect(screen.queryByText(/도착 칸과 출발 칸을 이어서 물어요/)).not.toBeInTheDocument();
    // #1328: everyone in full without 식수 needs no day table.
    expect(screen.queryByRole("button", { name: "일차별 식사·집회 설명" })).not.toBeInTheDocument();
    fireEvent.click(partial);
    // 새가족 only comes up once a middle group or cell is asked.
    expect(screen.queryByText(/새가족/)).not.toBeInTheDocument();

    const help = screen.getByRole("button", { name: "일차별 식사·집회 설명" });
    expect(help).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/실제로 참석 여부를 조사할 칸만 선택해 주세요/)).not.toBeVisible();
    fireEvent.click(help);
    expect(help).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/실제로 참석 여부를 조사할 칸만 선택해 주세요/)).toBeVisible();
    fireEvent.click(help);
    expect(screen.getByText(/실제로 참석 여부를 조사할 칸만 선택해 주세요/)).not.toBeVisible();
  });

  it("builds the form from the setup card and lets the operator click through the branches", async () => {
    await login({ userId: localUsers[0].userId });
    const retreat = await createEvent(localSpace.spaceId, {
      name: "겨울 수련회",
      startDate: "2027-01-22",
      endDate: "2027-01-24",
    });
    // #1328: a new card no longer offers 칸마다 고르기 or 집회만 받기, but a form saved with them
    // reads and builds as before.
    const created = await createForm(retreat.eventId);
    const start = initialSetup(null, 3, { eventType: null, features: new Set() });
    await putSetup(retreat.eventId, created.formId, {
      ...start,
      attendance: { ...start.attendance, worshipOnly: true, mode: "SLOTS" },
      transport: { ...start.transport, worshipShuttle: true },
    });
    renderSetup(retreat.eventId);

    const list = await questionList();
    expect(await list.findByText("참석 방식")).toBeInTheDocument();
    expect(list.getByText("숙박하는 밤을 모두 골라 주세요")).toBeInTheDocument();
    expect(list.getByText("개인정보 수집·이용에 동의해요")).toBeInTheDocument();

    // Preview: partial attendance opens its questions, and driving hides the way back.
    const preview = within(screen.getByRole("region", { name: "참가자 화면 미리보기" }));
    expect(preview.queryByText(/언제 도착할 예정인가요/)).not.toBeInTheDocument();
    expect(preview.queryByRole("radio", { name: "집회 차량" })).not.toBeInTheDocument();
    fireEvent.click(preview.getByRole("radio", { name: "부분 참석" }));
    expect(preview.getByText(/언제 도착할 예정인가요/)).toBeInTheDocument();
    expect(preview.getByRole("checkbox", { name: "첫째 밤 (1월 22일 (금))" })).toBeInTheDocument();
    // The vehicles wait for the days they depend on (#1384).
    expect(preview.queryByRole("radio", { name: "대중교통" })).not.toBeInTheDocument();
    fireEvent.click(preview.getAllByRole("checkbox", { name: /집회/ })[0]!);
    expect(preview.getByRole("radio", { name: "집회 차량" })).toBeInTheDocument();
    fireEvent.click(preview.getByRole("radio", { name: "대중교통" }));
    expect(preview.getByText(/어떻게 돌아가세요/)).toBeInTheDocument();
    fireEvent.click(preview.getByRole("radio", { name: "자차 (직접 운전)" }));
    expect(preview.queryByText(/어떻게 돌아가세요/)).not.toBeInTheDocument();
    expect(preview.getByText(/동승자를 태울 수 있나요/)).toBeInTheDocument();
    fireEvent.click(preview.getByRole("button", { name: "처음부터" }));
    expect(preview.queryByText(/동승자를 태울 수 있나요/)).not.toBeInTheDocument();

    // A generated question takes new wording only, and keeps it when the setup changes.
    expect(list.queryByRole("button", { name: "참석 방식 삭제" })).not.toBeInTheDocument();
    fireEvent.click(list.getByRole("button", { name: "참석 방식 수정" }));
    expect(screen.queryByRole("combobox", { name: "답변 유형" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "어떻게 참석하세요?" } });
    fireEvent.change(screen.getByRole("textbox", { name: "보기 1 문구" }), { target: { value: "전체 참석 (2박 3일)" } });
    fireEvent.click(screen.getByRole("button", { name: "문구 저장" }));
    expect(await list.findByText("어떻게 참석하세요?")).toBeInTheDocument();
    expect(previewRegion().getByRole("radio", { name: "전체 참석 (2박 3일)" })).toBeInTheDocument();

    openSetup();
    // The card reads the stored setup: three days, partial attendance, bus, car, transit.
    expect(screen.getByRole("checkbox", { name: "1일차 저녁" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "1일차 아침" })).not.toBeChecked();
    expect(screen.getByRole("rowheader", { name: "3일차 1월 24일 (일)" })).toBeInTheDocument();
    // What the table asks shows under it and follows the cells (#1331).
    const asked = within(screen.getByLabelText("참가자 화면"));
    expect(asked.getByText("참석할 프로그램과 식사를 선택해 주세요")).toBeInTheDocument();
    expect(asked.getByText("1월 22일 (금)")).toBeInTheDocument();
    const dinners = asked.getAllByText("저녁").length;
    fireEvent.click(screen.getByRole("checkbox", { name: "1일차 저녁" }));
    expect(asked.getAllByText("저녁")).toHaveLength(dinners - 1);
    fireEvent.click(screen.getByRole("checkbox", { name: "1일차 저녁" }));
    expect(screen.getByRole("checkbox", { name: "이름" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /집회만 받기/ })).toBeChecked();
    expect(screen.getByText(/도착·출발 시각, 숙박하는 밤, 참석할 식사·집회를 이어서 물어요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /부분 참석 받기/ }));
    fireEvent.click(screen.getByRole("button", { name: "설정 저장" }));
    await waitFor(() => expect(list.queryByText("숙박하는 밤을 모두 골라 주세요")).not.toBeInTheDocument());
    expect(list.getByText("어떻게 참석하세요?")).toBeInTheDocument();
    expect(previewRegion().getByRole("radio", { name: "전체 참석 (2박 3일)" })).toBeInTheDocument();
    expect(previewRegion().getByRole("radio", { name: "집회만 참석" })).toBeInTheDocument();
    expect(previewRegion().queryByRole("radio", { name: "부분 참석" })).not.toBeInTheDocument();
  });

  it("asks partial attendees for arrival and departure only, and previews the range (DEC-074)", async () => {
    await login({ userId: localUsers[0].userId });
    const retreat = await createEvent(localSpace.spaceId, {
      name: "도착 출발 수련회",
      startDate: "2027-01-22",
      endDate: "2027-01-24",
    });
    renderSetup(retreat.eventId);
    await startForm();
    await ensureSetup();

    // A retreat takes partial attendance as arrival and departure slots (#1328: no other way).
    expect(await screen.findByRole("checkbox", { name: /부분 참석 받기/ })).toBeChecked();
    await finishSetup();

    const list = await questionList();
    expect(await list.findByText("수련회장에 언제 도착하나요?")).toBeInTheDocument();
    expect(list.queryByText("숙박하는 밤을 모두 골라 주세요")).not.toBeInTheDocument();
    const sent = operatorRequests.findLast((request) => request.method === "PUT" && request.url.endsWith("/setup"));
    expect(sent?.body).toMatchObject({ attendance: { partial: true, worshipOnly: false, mode: "RANGE" } });

    // Preview: chips by day, a reversed range is caught on 출발, and the covered slots are listed.
    const preview = within(screen.getByRole("region", { name: "참가자 화면 미리보기" }));
    fireEvent.click(preview.getByRole("radio", { name: "부분 참석" }));
    expect(preview.getAllByText("1월 23일 (토)").length).toBeGreaterThan(0);
    fireEvent.click(preview.getByRole("radio", { name: "1월 23일 (토) 점심부터" }));
    // 출발 lists only the slots from the arrival on (#328), so a reversed range cannot be picked here.
    expect(preview.queryByRole("radio", { name: "1월 22일 (금) 집회까지" })).not.toBeInTheDocument();
    expect(preview.getByText("도착보다 앞선 칸은 빼고 보여 드려요.")).toBeInTheDocument();
    expect(preview.queryByText("이 일정에 포함돼요")).not.toBeInTheDocument();
    fireEvent.click(preview.getByRole("radio", { name: "1월 24일 (일) 아침까지" }));
    expect(preview.queryByText(/출발은 도착보다 앞일 수 없어요/)).not.toBeInTheDocument();
    const covered = within(preview.getByRole("status"));
    expect(covered.getByText("이 일정에 포함돼요")).toBeInTheDocument();
    expect(covered.getByText("점심 · 저녁 · 집회")).toBeInTheDocument();
    expect(covered.getByText("아침")).toBeInTheDocument();
  });

  it("shows vehicles by arrival and departure from a new card, previews it, and locks it (#328)", async () => {
    await login({ userId: localUsers[0].userId });
    const retreat = await createEvent(localSpace.spaceId, {
      name: "차량 수련회",
      startDate: "2027-01-22",
      endDate: "2027-01-24",
    });
    const created = await createForm(retreat.eventId);
    renderSetup(retreat.eventId);
    await ensureSetup();
    const timing = await screen.findByRole("checkbox", { name: /도착·출발 시점에 맞는 차량만 보여 주기/ }, { timeout: 4000 });
    expect(timing).toBeChecked();
    const sample = within(screen.getByLabelText("부분 참석자에게 보이는 가는 길 보기"));
    expect(sample.getByText("1월 22일 (금) 저녁부터 오면")).toBeInTheDocument();
    expect(sample.getByText("1월 23일 (토) 아침부터 오면")).toBeInTheDocument();
    expect(sample.getAllByText("단체 이동 차량")).toHaveLength(1);

    // Without partial attendance the switch means nothing.
    fireEvent.click(screen.getByRole("checkbox", { name: /부분 참석 받기/ }));
    expect(timing).toBeDisabled();
    expect(screen.getByText("부분 참석을 받을 때만 쓸 수 있어요.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /부분 참석 받기/ }));
    expect(timing).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "질문 만들기" }));
    await (await questionList()).findByText("수련회장에 언제 도착하나요?");
    const sent = operatorRequests.filter((request) => request.method === "PUT" && request.url.endsWith("/setup")).at(-1);
    expect(sent?.body).toMatchObject({ transport: { partialByTime: true } });

    // The preview follows the arrival slot and says why the bus is gone.
    const preview = within(screen.getByRole("region", { name: "참가자 화면 미리보기" }));
    fireEvent.click(preview.getByRole("radio", { name: "부분 참석" }));
    fireEvent.click(preview.getByRole("radio", { name: "1월 22일 (금) 저녁부터" }));
    // The vehicles wait for both ends (#1384).
    expect(preview.queryByRole("radio", { name: "대중교통" })).not.toBeInTheDocument();
    fireEvent.click(preview.getByRole("radio", { name: "1월 24일 (일) 점심까지" }));
    expect(preview.getAllByRole("radio", { name: "단체 이동 차량" })).toHaveLength(1);
    fireEvent.click(preview.getByRole("radio", { name: "1월 23일 (토) 점심부터" }));
    expect(preview.queryByRole("radio", { name: "단체 이동 차량" })).not.toBeInTheDocument();
    expect(preview.getByText(/첫 일정부터 오는 분만 단체 이동 차량을 탈 수 있어요/)).toBeInTheDocument();
    expect(preview.getByRole("radio", { name: "카풀 (다른 사람 차를 타요)" })).toBeInTheDocument();

    markSubmitted(retreat.eventId, created.formId);
    cleanup();
    renderSetup(retreat.eventId);
    await ensureSetup();
    expect(
      await screen.findByRole("checkbox", { name: /도착·출발 시점에 맞는 차량만 보여 주기/ }, { timeout: 4000 }),
    ).toBeDisabled();
    expect(screen.getByText(/켜 둔 동안에는 부분 참석 받기와 첫·마지막·집회 칸도 바꿀 수 없어요/)).toBeInTheDocument();
    server.use(
      http.put("/api/v1/operator/events/:eventId/forms/:formId/setup", () => problem(409, "FIELD_LOCKED", { detail: "hidden" })),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "1일차 저녁" }));
    fireEvent.click(screen.getByRole("button", { name: "설정 저장" }));
    expect(await screen.findByText(/부분 참석 받기와 첫·마지막·집회 칸은 바꿀 수 없어요/)).toBeInTheDocument();
  });

  it("keeps the attendance mode once applications are in, and explains a refused change", async () => {
    await login({ userId: localUsers[0].userId });
    const retreat = await createEvent(localSpace.spaceId, {
      name: "잠긴 수련회",
      startDate: "2027-01-22",
      endDate: "2027-01-24",
    });
    const created = await createForm(retreat.eventId);
    // A form saved slot by slot before #1328, with 부분 참석 off.
    const start = initialSetup(null, 3, { eventType: "RETREAT", features: new Set() });
    await putSetup(retreat.eventId, created.formId, {
      ...start,
      attendance: { ...start.attendance, partial: false, mode: "SLOTS" },
      transport: { ...start.transport, partialByTime: false },
    });
    markSubmitted(retreat.eventId, created.formId);
    renderSetup(retreat.eventId);
    await ensureSetup();
    // Turning 부분 참석 on keeps the stored mode once applications are in.
    fireEvent.click(await screen.findByRole("checkbox", { name: /부분 참석 받기/ }, { timeout: 4000 }));
    fireEvent.click(screen.getByRole("button", { name: "설정 저장" }));
    await waitFor(() =>
      expect(operatorRequests.filter((request) => request.method === "PUT" && request.url.endsWith("/setup")).at(-1)?.body).toMatchObject({
        attendance: { partial: true, mode: "SLOTS" },
      }),
    );
    await (await questionList()).findByText("숙박하는 밤을 모두 골라 주세요");
    await ensureSetup();

    // A page opened before the first application still sends the old choice: the 409 is explained.
    server.use(
      http.put("/api/v1/operator/events/:eventId/forms/:formId/setup", () => problem(409, "FIELD_LOCKED", { detail: "hidden" })),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /성별/ }));
    fireEvent.click(screen.getByRole("button", { name: "설정 저장" }));
    expect(await screen.findByText(/신청을 받은 뒤에는 조건을 바꿀 수 없어요/)).toBeInTheDocument();
  });

  it("lists middle groups as a dropdown with 새가족 and hides the cell for a newcomer", async () => {
    await login({ userId: localUsers[0].userId });
    const retreat = await createEvent(localSpace.spaceId, {
      name: "새가족 수련회",
      startDate: "2027-01-22",
      endDate: "2027-01-24",
    });
    renderSetup(retreat.eventId);
    await startForm();
    await ensureSetup();

    // There is no separate 새가족 switch any more.
    await screen.findByRole("checkbox", { name: "소속" });
    expect(screen.queryByRole("checkbox", { name: /새가족/ })).not.toBeInTheDocument();
    // 소속 opens its first unit, 중그룹 for a 수련회 (#1320); 아래 단위 adds 셀.
    fireEvent.click(screen.getByRole("checkbox", { name: "소속" }));
    expect(screen.getByRole("textbox", { name: "단위 이름" })).toHaveValue("중그룹");
    fireEvent.click(screen.getByRole("button", { name: "+ 아래 단위" }));
    expect(screen.getAllByRole("textbox", { name: "단위 이름" }).map((input) => (input as HTMLInputElement).value)).toEqual(["중그룹", "셀"]);
    // Each unit is typed until the operator lists names to choose from (#1320).
    expect(screen.queryByRole("textbox", { name: /목록/ })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "중그룹 받는 방식" })).getByRole("radio", { name: "목록에서 고르기" }));
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "셀 받는 방식" })).getByRole("radio", { name: "목록에서 고르기" }));
    // Each list shows its own example (#526).
    expect(screen.getByRole("textbox", { name: /중그룹 목록/ })).toHaveAttribute(
      "placeholder",
      "한 줄에 하나씩 적어 주세요\n예) 1중그룹\n2중그룹",
    );
    expect(screen.getByRole("textbox", { name: /셀 목록/ })).toHaveAttribute(
      "placeholder",
      "한 줄에 하나씩 적어 주세요\n예) 1셀\n2셀",
    );
    fireEvent.change(screen.getByRole("textbox", { name: /중그룹 목록/ }), { target: { value: "1중그룹\n2중그룹\n" } });
    expect(screen.getByRole("checkbox", { name: /목록 끝에 '새가족' 붙이기/ })).toBeChecked();
    expect(screen.getByText(/새가족으로 분류하고 셀은 묻지 않아요/)).toBeInTheDocument();
    await finishSetup();

    const list = await questionList();
    expect(await list.findByText("중그룹")).toBeInTheDocument();
    const sent = operatorRequests.filter((request) => request.method === "PUT" && request.url.endsWith("/setup"));
    expect(sent.at(-1)?.body).toMatchObject({ middleGroups: ["1중그룹", "2중그룹", ""], cells: [], middleGroupWord: null, cellWord: null });
    expect(sent.at(-1)?.body).not.toHaveProperty("newcomer");
    const preview = within(screen.getByRole("region", { name: "참가자 화면 미리보기" }));
    const middle = await preview.findByRole("combobox", { name: /중그룹/ });
    expect(optionLabels(middle)).toContain("새가족");
    // The cell is asked only after a listed middle group.
    expect(preview.queryByRole("textbox", { name: /^셀/ })).not.toBeInTheDocument();
    chooseOptionByLabel(middle, "1중그룹");
    expect(await preview.findByRole("textbox", { name: /^셀/ })).toBeInTheDocument();
    chooseOption(middle, "opt_newcomer");
    await waitFor(() => expect(preview.queryByRole("textbox", { name: /^셀/ })).not.toBeInTheDocument());
  });

  it("asks commuters to skip lodging by default in a new RANGE setup and can turn it off", async () => {
    await login({ userId: localUsers[0].userId });
    const retreat = await createEvent(localSpace.spaceId, {
      name: "통근 수련회",
      startDate: "2027-01-22",
      endDate: "2027-01-24",
    });
    renderSetup(retreat.eventId);
    await startForm();
    await ensureSetup();

    const commute = await screen.findByRole("checkbox", { name: /통근자 숙박 제외 받기/ });
    expect(commute).toBeChecked();
    await finishSetup();
    const preview = within(await screen.findByRole("region", { name: "참가자 화면 미리보기" }));
    const puts = () => operatorRequests.filter((request) => request.method === "PUT" && request.url.endsWith("/setup"));
    await waitFor(() => expect(puts().at(-1)?.body).toMatchObject({ attendance: { mode: "RANGE", noLodging: true } }));
    fireEvent.click(preview.getByRole("radio", { name: "전체 참석" }));
    expect(await preview.findByRole("checkbox", { name: "수련회장에서 숙박하지 않아요" })).toBeInTheDocument();

    openSetup();
    fireEvent.click(screen.getByRole("checkbox", { name: /통근자 숙박 제외 받기/ }));
    fireEvent.click(screen.getByRole("button", { name: "설정 저장" }));
    await waitFor(() => expect(puts().at(-1)?.body).toMatchObject({ attendance: { noLodging: false } }));
    fireEvent.click(await previewRegion().findByRole("radio", { name: "전체 참석" }));
    await waitFor(() =>
      expect(previewRegion().queryByRole("checkbox", { name: "수련회장에서 숙박하지 않아요" })).not.toBeInTheDocument(),
    );
  });

  it("lets the operator name 소속 and add, rename and remove day-table columns (#1320)", async () => {
    await login({ userId: localUsers[0].userId });
    const school = await createEvent(localSpace.spaceId, {
      name: "겨울 성경학교",
      startDate: "2027-01-29",
      endDate: "2027-01-30",
      eventType: "BIBLE_SCHOOL",
    });
    renderSetup(school.eventId);
    await startForm();
    await ensureSetup();

    // 성경학교: 소속 is called 반. 부분 참석 brings the day table (#1328).
    fireEvent.click(await screen.findByRole("checkbox", { name: /부분 참석 받기/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "소속" }));
    expect(screen.getByRole("textbox", { name: "단위 이름" })).toHaveValue("반");
    fireEvent.click(screen.getByRole("radio", { name: "목록에서 고르기" }));
    fireEvent.change(screen.getByRole("textbox", { name: /반 목록/ }), { target: { value: "사랑반\n기쁨반" } });
    // A children's event has no 새가족 at the end of the list.
    expect(screen.getByRole("checkbox", { name: /목록 끝에 '새가족' 붙이기/ })).not.toBeChecked();

    // A column of its own: 간식, a meal at 15:00.
    fireEvent.click(screen.getByRole("button", { name: "칸 추가" }));
    const name = screen.getByRole("textbox", { name: "칸 이름" });
    fireEvent.change(name, { target: { value: "간식" } });
    expect(screen.getByRole("radio", { name: "식사" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "완료" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "1일차 간식" }));

    // The usual 점심 renamed, then 집회 removed.
    fireEvent.click(screen.getByRole("button", { name: "점심 칸 수정하기" }));
    fireEvent.change(screen.getByRole("textbox", { name: "칸 이름" }), { target: { value: "도시락" } });
    fireEvent.click(screen.getByRole("button", { name: "완료" }));
    fireEvent.click(screen.getByRole("button", { name: "집회 칸 수정하기" }));
    fireEvent.click(screen.getByRole("button", { name: "칸 빼기" }));
    expect(screen.queryByRole("checkbox", { name: "1일차 집회" })).not.toBeInTheDocument();

    await finishSetup();
    const list = await questionList();
    expect(await list.findByText("반")).toBeInTheDocument();
    const body = operatorRequests.filter((request) => request.method === "PUT" && request.url.endsWith("/setup")).at(-1)?.body as {
      columns: { key: string; label: string | null; kind: string }[];
      schedule: Record<string, boolean>[];
      middleGroupWord: string;
    };
    expect(body.middleGroupWord).toBe("반");
    expect(body).toMatchObject({ middleGroups: ["사랑반", "기쁨반"], newcomerOption: false });
    expect(body.columns.map((column) => [column.label, column.kind])).toEqual([
      ["도시락", "LUNCH"],
      ["간식", "MEAL"],
    ]);
    const snack = body.columns[1].key;
    expect(body.schedule[0]).toEqual({ lunch: true, [snack]: true });
    expect(body.schedule[1]).toEqual({ lunch: true, [snack]: false });
    // #1328: a 성경학교 asks only the days a partial attendee comes.
    expect(body).toMatchObject({ attendance: { partial: true, worshipOnly: false, mode: "DAYS" } });
    const preview = within(screen.getByRole("region", { name: "참가자 화면 미리보기" }));
    fireEvent.click(await preview.findByRole("radio", { name: "부분 참석" }));
    expect(await preview.findByText("참석하는 날짜를 모두 골라 주세요")).toBeInTheDocument();
    expect(preview.getByRole("checkbox", { name: "1월 29일 (금)" })).toBeInTheDocument();
    expect(preview.getByRole("checkbox", { name: "1월 30일 (토)" })).toBeInTheDocument();
    expect(preview.queryByRole("radio", { name: /부터$/ })).not.toBeInTheDocument();
  });

  it("names the place by event type in the sample and the generated questions (DEC-128)", async () => {
    await login({ userId: localUsers[0].userId });
    const school = await createEvent(localSpace.spaceId, {
      name: "여름 성경학교",
      startDate: "2027-07-22",
      endDate: "2027-07-24",
      eventType: "BIBLE_SCHOOL",
    });
    renderSetup(school.eventId);
    await startForm();
    await ensureSetup();
    // #1297: 성경학교 starts without 부분 참석, and without 숙박·이동 while 숙소·차량 are off.
    const partial = await screen.findByRole("checkbox", { name: /부분 참석 받기/ });
    expect(partial).not.toBeChecked();
    expect(screen.queryByText("통근자 숙박 제외 받기")).not.toBeInTheDocument();
    expect(screen.queryByText("운영하는 이동 수단")).not.toBeInTheDocument();
    // #1328: everyone in full without 식수 needs no day table; 부분 참석 brings it.
    expect(screen.queryByRole("checkbox", { name: "1일차 점심" })).not.toBeInTheDocument();
    fireEvent.click(partial);
    // A day of 성경학교 has 예배 and 점심 only (#1320).
    expect(screen.getByRole("checkbox", { name: "1일차 점심" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "1일차 집회" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "1일차 저녁" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "1일차 아침" })).not.toBeInTheDocument();
    // DEC-147: the operator decides whether a chosen day counts in full.
    expect(screen.getByRole("radio", { name: "날짜만 묻고, 그날은 모두 참석으로 집계" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "날짜마다 참석할 프로그램도 묻기" }));
    // Turning 부분 참석 off and on keeps the choice.
    fireEvent.click(partial);
    expect(screen.queryByRole("radio", { name: /그날은 모두 참석으로 집계/ })).not.toBeInTheDocument();
    fireEvent.click(partial);
    expect(screen.getByRole("radio", { name: "날짜마다 참석할 프로그램도 묻기" })).toBeChecked();
    expect(within(screen.getByLabelText("참가자 화면")).getByText("참석할 프로그램과 식사를 선택해 주세요")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "날짜만 묻고, 그날은 모두 참석으로 집계" }));
    expect(screen.queryByText(/수련회장/)).not.toBeInTheDocument();
    await finishSetup();

    const list = await questionList();
    expect(await list.findByText("참석하는 날짜를 모두 골라 주세요")).toBeInTheDocument();
    expect(list.queryByText("갈 때 어떻게 가세요?")).not.toBeInTheDocument();
    expect(list.queryByText("숙박")).not.toBeInTheDocument();
    expect(screen.queryByText(/수련회장/)).not.toBeInTheDocument();
    cleanup();

    const camp = await createEvent(localSpace.spaceId, {
      name: "여름 캠프",
      startDate: "2027-07-22",
      endDate: "2027-07-24",
      eventType: "CAMP",
    });
    renderSetup(camp.eventId);
    await startForm();
    await ensureSetup();
    await finishSetup();
    expect(await (await questionList()).findByText("캠프장에 언제 도착하나요?")).toBeInTheDocument();
    cleanup();

    const retreat = await createEvent(localSpace.spaceId, {
      name: "겨울 수련회",
      startDate: "2027-02-25",
      endDate: "2027-02-27",
      eventType: "RETREAT",
    });
    renderSetup(retreat.eventId);
    await startForm();
    await ensureSetup();
    expect(await screen.findByText(/'수련회장에서 숙박하지 않아요' 체크를 보여요/)).toBeInTheDocument();
    await finishSetup();
    expect(await (await questionList()).findByText("수련회장에 언제 도착하나요?")).toBeInTheDocument();
  });

  it("takes no partial attendance on a trip, so the card has no 참석 방식 (#1328)", async () => {
    await login({ userId: localUsers[0].userId });
    const trip = await createEvent(localSpace.spaceId, {
      name: "여름 비전트립",
      startDate: "2027-07-22",
      endDate: "2027-07-26",
      eventType: "VISION_TRIP",
    });
    renderSetup(trip.eventId);
    await startForm();
    await ensureSetup();
    expect(await screen.findByRole("checkbox", { name: "성별" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "참석 방식" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /부분 참석 받기/ })).not.toBeInTheDocument();
    await finishSetup();
    const list = await questionList();
    expect(await list.findByText("개인정보 수집·이용에 동의해요")).toBeInTheDocument();
    expect(list.queryByText("참석 방식")).not.toBeInTheDocument();
    // Everyone in full without 식수: no day table either.
    expect(screen.queryByText("일차별 식사·집회")).not.toBeInTheDocument();
  });

  it("shows the day table on a trip once 식수 is on (#1328)", async () => {
    await login({ userId: localUsers[0].userId });
    const trip = await createEvent(localSpace.spaceId, {
      name: "식수 아웃리치",
      startDate: "2027-07-22",
      endDate: "2027-07-23",
      eventType: "OUTREACH",
    });
    await turnOnFeature(trip.eventId, "meals");
    renderSetup(trip.eventId);
    await startForm();
    await ensureSetup();
    expect(await screen.findByRole("checkbox", { name: "1일차 점심" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /부분 참석 받기/ })).not.toBeInTheDocument();
  });

  it("rewords and moves base questions and turns 또래 off", async () => {
    await login({ userId: localUsers[0].userId });
    renderSetup();
    await startForm();
    await ensureSetup();
    const list = await questionList();
    expect(await list.findByText("또래")).toBeInTheDocument();
    // 이름 is always asked: its 사용 switch sits in the same place, on and disabled.
    expect(list.getByRole("switch", { name: "이름 사용" })).toBeChecked();
    expect(list.getByRole("switch", { name: "이름 사용" })).toBeDisabled();
    expect(list.queryByRole("button", { name: "이름 삭제" })).not.toBeInTheDocument();

    fireEvent.click(list.getByRole("button", { name: "전화 수정" }));
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "연락처" } });
    fireEvent.change(screen.getByRole("textbox", { name: "안내 문구 (선택)" }), { target: { value: "010-0000-0000" } });
    fireEvent.click(screen.getByRole("button", { name: "문구 저장" }));
    expect(await list.findByText("연락처")).toBeInTheDocument();
    const patched = operatorRequests.filter((request) => request.method === "PATCH" && request.url.includes("/fields/"));
    expect(patched.at(-1)?.body).toEqual({
      label: "연락처",
      description: null,
      config: { placeholder: "010-0000-0000" },
    });
    const preview = within(screen.getByRole("region", { name: "참가자 화면 미리보기" }));
    expect(preview.getByPlaceholderText("010-0000-0000")).toBeInTheDocument();

    fireEvent.click(list.getByRole("button", { name: "또래 위로" }));
    await waitFor(() => {
      const order = operatorRequests.filter((request) => request.method === "PUT" && request.url.endsWith("/order"));
      expect(order).toHaveLength(1);
    });
    await waitFor(() =>
      expect(list.getAllByRole("listitem")[1]).toHaveTextContent("또래"),
    );

    const cohortSwitch = list.getByRole("switch", { name: "또래 사용" });
    expect(cohortSwitch).toBeChecked();
    fireEvent.click(cohortSwitch);
    expect(await list.findByText("꺼짐")).toBeInTheDocument();
    expect(list.getByRole("switch", { name: "또래 사용" })).not.toBeChecked();
    expect(preview.queryByPlaceholderText("예: 94")).not.toBeInTheDocument();
    fireEvent.click(list.getByRole("switch", { name: "또래 사용" }));
    await waitFor(() => expect(preview.getByPlaceholderText("예: 94")).toBeInTheDocument());
  });
  it("turns 또래 off from the setup card without resetting the card or blocking the page", async () => {
    await login({ userId: localUsers[0].userId });
    const retreat = await createEvent(localSpace.spaceId, {
      name: "겨울 수련회",
      startDate: "2027-01-22",
      endDate: "2027-01-23",
    });
    renderSetup(retreat.eventId);
    await startForm();
    await ensureSetup();
    await finishSetup();
    const list = await questionList();
    expect(await list.findByText("성별")).toBeInTheDocument();

    // An unsaved choice on the card, then the 또래 switch.
    openSetup();
    fireEvent.click(screen.getByRole("checkbox", { name: "소속" }));
    const cohort = screen.getByRole("checkbox", { name: /^또래/ });
    fireEvent.click(cohort);
    // Nothing goes into a loading or disabled state while the switch saves.
    expect(cohort).toBeEnabled();
    expect(screen.getByRole("button", { name: "신청 열기" })).toBeEnabled();
    expect(list.getByRole("button", { name: "성별 수정" })).toBeEnabled();
    await waitFor(() => expect(cohort).not.toBeChecked());
    expect(await list.findByText("꺼짐")).toBeInTheDocument();
    await waitFor(() => {
      const patched = operatorRequests.filter((request) => request.method === "PATCH" && request.url.includes("/fields/"));
      expect(patched.at(-1)?.body).toEqual({ hidden: true });
    });
    // The server answered with a new form; the unsaved card choice is still there.
    expect(screen.getByRole("checkbox", { name: "소속" })).toBeChecked();
    expect(screen.getByRole("button", { name: "설정 저장" })).toBeEnabled();
  });
});

describe("신청 수정 받기 (#427)", () => {
  function editsPanel() {
    return screen.getByRole("region", { name: "신청 수정 받기" });
  }

  it("closes and reopens edits apart from applications", async () => {
    setLifecycle(localEvent.eventId, "ACTIVE", 1);
    await login({ userId: localUsers[0].userId });
    const form = await createForm(localEvent.eventId);
    await setAccepting(localEvent.eventId, form.formId, true);
    renderSetup();
    expect(await within(await screen.findByRole("region", { name: "신청 수정 받기" })).findByText(/참가자가 낸 신청을 직접 고칠 수 있어요/)).toBeInTheDocument();

    // Closing applications after one came in keeps edits open, and the state says 신청 닫힘 (#498).
    markSubmitted(localEvent.eventId, form.formId);
    fireEvent.click(screen.getByRole("button", { name: "신청 닫기" }));
    expect(await screen.findByRole("heading", { name: "신청 닫힘" })).toBeInTheDocument();
    expect(screen.queryByText("설정 중")).not.toBeInTheDocument();
    expect(within(editsPanel()).getByText(/신청은 닫혔지만 이미 낸 신청은 고칠 수 있어요/)).toBeInTheDocument();

    const mark = operatorRequests.length;
    const toggle = within(editsPanel()).getByRole("switch", { name: "신청 수정 받기" });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-busy", "true");
    expect(toggle).toBeChecked();
    expect(await within(editsPanel()).findByText(/참가자는 낸 신청을 보기만 해요/)).toBeInTheDocument();
    expect(toggle).not.toBeChecked();
    fireEvent.click(within(editsPanel()).getByRole("switch", { name: "신청 수정 받기" }));
    expect(await within(editsPanel()).findByText(/신청은 닫혔지만 이미 낸 신청은 고칠 수 있어요/)).toBeInTheDocument();
    expect(toggle).toBeChecked();
    const bodies = operatorRequests
      .slice(mark)
      .filter((request) => request.method === "PATCH" && /\/forms\/[^/]+$/.test(request.url))
      .map((request) => request.body);
    expect(bodies).toEqual([{ acceptingEdits: false }, { acceptingEdits: true }]);
    expect((await getForm(localEvent.eventId, form.formId)).acceptingApplications).toBe(false);
  });

  it("opens edits in a DRAFT event (DEC-111)", async () => {
    await login({ userId: localUsers[0].userId });
    const form = await createForm(localEvent.eventId);
    storeSetAccepting(localEvent.eventId, form.formId, localUsers[0].userId, { acceptingEdits: false });
    renderSetup();
    expect(await screen.findByText(/참가자는 낸 신청을 보기만 해요/)).toBeInTheDocument();
    const toggle = within(editsPanel()).getByRole("switch", { name: "신청 수정 받기" });
    expect(toggle).not.toBeChecked();
    expect(toggle).toBeEnabled();
    fireEvent.click(toggle);
    await waitFor(() => expect(within(editsPanel()).getByRole("switch", { name: "신청 수정 받기" })).toBeChecked());
  });

  it("explains a refusal from the server without its detail", async () => {
    setLifecycle(localEvent.eventId, "ACTIVE", 1);
    await login({ userId: localUsers[0].userId });
    await createForm(localEvent.eventId);
    server.use(
      http.patch("/api/v1/operator/events/:eventId/forms/:formId", () =>
        problem(409, "INVALID_STATE_TRANSITION", { detail: "hidden from the screen" }),
      ),
    );
    renderSetup();
    fireEvent.click(await within(await screen.findByRole("region", { name: "신청 수정 받기" })).findByRole("switch", { name: "신청 수정 받기" }));
    expect(await screen.findByText("끝난 행사는 신청 수정을 받을 수 없어요.")).toBeInTheDocument();
    // The refusal leaves the switch where the saved setting is.
    expect(screen.getByRole("switch", { name: "신청 수정 받기" })).toBeChecked();
    expect(screen.queryByText("hidden from the screen")).not.toBeInTheDocument();
  });

  it("shows the state without a button to an operator without FORM_WRITE, and nothing to change once ended", async () => {
    await login({ userId: localUsers[0].userId });
    await createForm(localEvent.eventId);
    revokePermissions(localEvent.eventId, localUsers[1].userId, ["FORM_WRITE"]);
    await login({ userId: localUsers[1].userId });
    renderSetup();
    expect(await screen.findByText(/참가자가 낸 신청을 직접 고칠 수 있어요/)).toBeInTheDocument();
    await waitFor(() => expect(operatorRequests.some((request) => request.url.includes("/permissions"))).toBe(true));
    expect(within(editsPanel()).queryByRole("switch")).not.toBeInTheDocument();

    cleanup();
    setLifecycle(localEvent.eventId, "ENDED", 2);
    await login({ userId: localUsers[0].userId });
    renderSetup();
    expect(await screen.findByText("행사가 끝나서 신청을 고칠 수 없어요.", { exact: false })).toBeInTheDocument();
    expect(within(editsPanel()).queryByRole("switch")).not.toBeInTheDocument();
  });
});

describe("신청 기간 (DEC-095, #574)", () => {
  function periodPanel() {
    return screen.getByRole("region", { name: "신청 기간" });
  }

  function periodBodies(mark: number) {
    return operatorRequests
      .slice(mark)
      .filter((request) => request.method === "PATCH" && /\/forms\/[^/]+$/.test(request.url))
      .map((request) => request.body);
  }

  async function fillPeriod(opens: string, closes: string) {
    fireEvent.click(await within(periodPanel()).findByRole("button", { name: "기간 정하기" }));
    fillDateTime(periodPanel(), "여는", opens);
    fillDateTime(periodPanel(), "닫는", closes);
    fireEvent.click(within(periodPanel()).getByRole("button", { name: "저장" }));
  }

  it("reserves a period, shows when it opens, and cancels it", async () => {
    setLifecycle(localEvent.eventId, "ACTIVE", 1);
    await login({ userId: localUsers[0].userId });
    await createSetForm(localEvent.eventId);
    renderSetup();
    expect(await within(await screen.findByRole("region", { name: "신청 기간" }, { timeout: 4000 })).findByText("정하지 않음")).toBeInTheDocument();

    const mark = operatorRequests.length;
    await fillPeriod("2099-12-15T09:00", "2100-02-01T00:00");
    expect(await screen.findByRole("heading", { name: "12월 15일 (화) 오전 9:00에 열려요" })).toBeInTheDocument();
    expect(within(periodPanel()).getByText("12월 15일 (화) 오전 9:00 – 1월 31일 (일) 밤 12:00")).toBeInTheDocument();
    expect(periodBodies(mark)).toEqual([{ opensAt: "2099-12-15T09:00:00+09:00", closesAt: "2100-02-01T00:00:00+09:00" }]);

    // 예약 취소 turns the switch off and clears the opening time; the closing time stays and shows (#698).
    fireEvent.click(screen.getByRole("button", { name: "예약 취소" }));
    expect(await screen.findByRole("heading", { name: "참가 신청을 준비해 보세요." })).toBeInTheDocument();
    expect(within(periodPanel()).getByText("1월 31일 (일) 밤 12:00까지")).toBeInTheDocument();

    // 신청 열기 then opens with the same closing time the panel showed.
    fireEvent.click(screen.getByRole("button", { name: "신청 열기" }));
    expect(await screen.findByRole("heading", { name: "신청 받는 중" })).toBeInTheDocument();
    expect(screen.getByText("1월 31일 (일) 밤 12:00에 닫혀요")).toBeInTheDocument();
    expect(within(periodPanel()).getByText("1월 31일 (일) 밤 12:00까지")).toBeInTheDocument();
  });

  it("reads the form again when the reserved opening and closing times pass (#696)", async () => {
    setLifecycle(localEvent.eventId, "ACTIVE", 1);
    await login({ userId: localUsers[0].userId });
    const created = await createForm(localEvent.eventId);
    await setAccepting(localEvent.eventId, created.formId, true);
    const soon = (ms: number) => new Date(Date.now() + ms).toISOString();
    const opens = soon(3500);
    setStoredPeriod(localEvent.eventId, created.formId, opens, soon(7000));
    renderSetup();
    expect(await screen.findByRole("button", { name: "예약 취소" }, { timeout: 4000 })).toBeInTheDocument();
    // The screen is left untouched; the opening time passes and the state follows without a reload.
    expect(await screen.findByRole("heading", { name: "신청 받는 중" }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "예약 취소" })).not.toBeInTheDocument();
    // The same for the closing time.
    expect(await screen.findByRole("heading", { name: "신청 닫힘" }, { timeout: 6000 })).toBeInTheDocument();
  }, 20000);

  it("checks the order before saving", async () => {
    setLifecycle(localEvent.eventId, "ACTIVE", 1);
    await login({ userId: localUsers[0].userId });
    await createForm(localEvent.eventId);
    renderSetup();
    await screen.findByRole("region", { name: "신청 기간" }, { timeout: 4000 });
    const mark = operatorRequests.length;
    await fillPeriod("2099-12-15T09:00", "2099-12-15T08:00");
    expect(within(periodPanel()).getByRole("alert")).toHaveTextContent("닫는 시각은 여는 시각보다 늦어야 해요.");
    expect(periodBodies(mark)).toEqual([]);
  });

  it("checks a passed closing time before asking to start a DRAFT event (#668)", async () => {
    await login({ userId: localUsers[0].userId });
    await createForm(localEvent.eventId);
    renderSetup();
    await screen.findByRole("region", { name: "신청 기간" }, { timeout: 4000 });
    const mark = operatorRequests.length;
    await fillPeriod("", "2020-12-01T09:00");
    expect(within(periodPanel()).getByRole("alert")).toHaveTextContent("닫는 시각은 현재 시각보다 늦어야 해요.");
    expect(screen.queryByRole("button", { name: "시작하기" })).not.toBeInTheDocument();
    expect(operatorRequests.slice(mark).filter((request) => request.method !== "GET")).toEqual([]);
  });

  it("keeps 신청 열기 off until the dates are put in right there (#907, #1188)", async () => {
    Object.assign(eventById(localEvent.eventId)!, { startDate: null, endDate: null });
    await login({ userId: localUsers[0].userId });
    await createForm(localEvent.eventId);
    renderSetup();
    const dates = await screen.findByRole("form", { name: "행사 날짜" }, { timeout: 4000 });
    expect(screen.getByRole("button", { name: "신청 열기" })).toBeDisabled();
    // A reservation would open applications too, so the period card waits for the dates as well.
    expect(screen.queryByRole("region", { name: "신청 기간" })).not.toBeInTheDocument();
    const id = localEvent.eventId;
    fireEvent.change(document.getElementById(`event-dates-start-${id}-picker`)!, { target: { value: "2027-02-25" } });
    fireEvent.click(within(dates).getByRole("button", { name: "날짜 저장" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "신청 열기" })).toBeEnabled(), { timeout: 4000 });
    expect(screen.queryByRole("form", { name: "행사 날짜" })).toBeNull();
    expect(eventById(id)).toMatchObject({ startDate: "2027-02-25", endDate: "2027-02-25" });
  });

  it("tells the operator that applications lock the period when asking to start the event (#907)", async () => {
    await login({ userId: localUsers[0].userId });
    await createSetForm(localEvent.eventId);
    renderSetup();
    fireEvent.click(await screen.findByRole("button", { name: "신청 열기" }, { timeout: 4000 }));
    expect(await screen.findByText("신청이 들어오면 행사 기간을 바꿀 수 없어요.")).toBeInTheDocument();
  });

  it("saves the period of a DRAFT event after the same confirmation as 신청 열기", async () => {
    await login({ userId: localUsers[0].userId });
    await createSetForm(localEvent.eventId);
    renderSetup();
    await screen.findByRole("region", { name: "신청 기간" }, { timeout: 4000 });
    await fillPeriod("2099-12-15T09:00", "");
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "신청 열기" }));
    expect(await screen.findByRole("heading", { name: "12월 15일 (화) 오전 9:00에 열려요" })).toBeInTheDocument();
    expect(within(periodPanel()).getByText("12월 15일 (화) 오전 9:00부터")).toBeInTheDocument();
  });

  it("reads as open with its closing time, and closed once that time passed", async () => {
    setLifecycle(localEvent.eventId, "ACTIVE", 1);
    await login({ userId: localUsers[0].userId });
    const form = await createForm(localEvent.eventId);
    await setAccepting(localEvent.eventId, form.formId, true);
    setStoredPeriod(localEvent.eventId, form.formId, null, "2099-02-01T00:00:00+09:00");
    const { unmount } = renderSetup();
    expect(await screen.findByRole("heading", { name: "신청 받는 중" }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText("1월 31일 (토) 밤 12:00에 닫혀요")).toBeInTheDocument();
    unmount();

    markSubmitted(localEvent.eventId, form.formId);
    setStoredPeriod(localEvent.eventId, form.formId, null, "2020-02-01T00:00:00+09:00");
    renderSetup();
    expect(await screen.findByRole("heading", { name: "신청 닫힘" }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText("1월 31일 (금) 밤 12:00에 닫혔어요")).toBeInTheDocument();
    // Already applied people keep editing: only 신청 수정 받기 counts.
    expect(within(screen.getByRole("region", { name: "신청 수정 받기" })).getByText(/신청은 닫혔지만 이미 낸 신청은 고칠 수 있어요/)).toBeInTheDocument();

    // 신청 열기 opens now and drops the passed closing time.
    fireEvent.click(screen.getByRole("button", { name: "신청 열기" }));
    expect(await screen.findByRole("heading", { name: "신청 받는 중" })).toBeInTheDocument();
    expect((await getForm(localEvent.eventId, form.formId)).closesAt).toBeNull();
  });

  it("adds a question bundle once, fitting bundles first (DEC-129, #1225)", async () => {
    await login({ userId: localUsers[0].userId });
    const school = await createEvent(localSpace.spaceId, {
      name: "여름성경학교",
      startDate: "2027-07-20",
      endDate: "2027-07-22",
      eventType: "BIBLE_SCHOOL",
    });
    const created = await createForm(school.eventId);
    renderSetup(school.eventId);
    const trigger = await screen.findByRole("button", { name: "질문 묶음 추가" }, { timeout: 4000 });
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: "질문 묶음 추가" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.getAttribute("aria-label"))).toEqual(["보호자", "아이 정보", "해외"]);
    expect(within(menu).getAllByRole("separator")).toHaveLength(1);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "보호자" }));
    const list = await questionList();
    // The guardian's phone is the form's own 전화, asked once (#1298).
    expect(await list.findByText("보호자 전화")).toBeInTheDocument();
    expect(list.getByText("보호자 이름")).toBeInTheDocument();
    expect(list.queryByText("비상 연락처")).not.toBeInTheDocument();
    expect(list.getByText("보호자 관계")).toBeInTheDocument();
    // They are ordinary questions: the operator can delete them from the editor.
    fireEvent.click(list.getByRole("button", { name: "보호자 이름 수정" }));
    expect(screen.getByRole("button", { name: "보호자 이름 삭제" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "미리보기" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "질문 묶음 추가" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "질문 묶음 추가" }));
    expect(screen.getByRole("menuitem", { name: "보호자" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "해외" })).toHaveAccessibleDescription("비상 연락처 이름비상 연락처 관계비상 연락처여권이 있나요?여권 영문 이름여권 만료일");
    fireEvent.click(screen.getByRole("menuitem", { name: "해외" }));
    expect(await list.findByText("여권 만료일")).toBeInTheDocument();
    const detail = await getForm(school.eventId, created.formId);
    const labels = detail.fields.map((field) => field.label);
    expect(labels.filter((label) => label === "비상 연락처")).toHaveLength(1);
    expect(labels[1]).toBe("보호자 전화");
    expect(labels.slice(3)).toEqual(["보호자 이름", "보호자 관계", "비상 연락처 이름", "비상 연락처 관계", "비상 연락처", "여권이 있나요?", "여권 영문 이름", "여권 만료일", "보호자로서 아이의 개인정보 수집·이용에 동의해요"]);
    const phone = detail.fields.find((field) => field.label === "비상 연락처")!;
    expect(phone).toMatchObject({ kind: "CUSTOM", answerType: "SHORT_TEXT", required: true, config: { format: "PHONE" } });
  });

  it("asks 구분 on a 성경학교 and keeps the 보호자 questions for 참가자 only (#1303)", async () => {
    await login({ userId: localUsers[0].userId });
    const school = await createEvent(localSpace.spaceId, {
      name: "유치부 성경학교",
      startDate: "2027-07-20",
      endDate: "2027-07-22",
      eventType: "BIBLE_SCHOOL",
    });
    const created = await createForm(school.eventId);
    renderSetup(school.eventId);
    // A bundle added before the setup: 구분 narrows it once the questions are made.
    fireEvent.click(await screen.findByRole("button", { name: "질문 묶음 추가" }, { timeout: 4000 }));
    fireEvent.click(within(screen.getByRole("menu", { name: "질문 묶음 추가" })).getByRole("menuitem", { name: "보호자" }));
    expect(await (await questionList()).findByText("보호자 이름")).toBeInTheDocument();
    expect(await screen.findByRole("checkbox", { name: "참가자·교사 구분" })).toBeChecked();
    // The bundle also rewords 전화 as 보호자 전화 (#1298): wait until that is saved too.
    await waitFor(() => expect(screen.getByRole("button", { name: "질문 만들기" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "질문 만들기" }));
    await waitFor(async () => {
      const fields = (await getForm(school.eventId, created.formId)).fields;
      const role = fields.find((field) => field.presetKey === "ROLE")!;
      expect(fields.find((field) => field.label === "보호자 이름")?.showWhen).toEqual({ fieldId: role.fieldId, optionIds: ["opt_participant"] });
    });
    const fields = (await getForm(school.eventId, created.formId)).fields;
    // The guardian's phone is the form's own 전화 (#1298): asked of everyone, never narrowed.
    expect(fields.find((field) => field.label === "보호자 전화")?.showWhen).toBeNull();
    // 아이 정보 added after: 나이·학년 and 사진 동의 for 참가자, 알레르기 and its 건강 정보 동의 after they say they have one (#1384).
    await waitFor(() => expect(screen.getByRole("button", { name: "질문 묶음 추가" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "질문 묶음 추가" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "아이 정보" }));
    expect(await (await questionList()).findByText("나이·학년", { selector: ".registration-setup__label" })).toBeInTheDocument();
    const after = (await getForm(school.eventId, created.formId)).fields;
    expect(after.find((field) => field.label === "나이·학년")?.showWhen).not.toBeNull();
    const gate = after.find((field) => field.label === "알레르기나 복용약이 있나요?")!;
    expect(gate.showWhen).not.toBeNull();
    expect(after.find((field) => field.label === "알레르기·복용약")?.showWhen).toEqual({ fieldId: gate.fieldId, equals: true });
    expect(after.find((field) => field.label === "건강 정보 수집·이용에 동의해요")?.showWhen).toEqual({ fieldId: gate.fieldId, equals: true });
  });

  it("makes the questions of the kind, 보호자 and 동의 included, with the form (DEC-146)", async () => {
    await login({ userId: localUsers[0].userId });
    const school = await createEvent(localSpace.spaceId, {
      name: "초등부 성경학교",
      startDate: "2027-07-20",
      endDate: "2027-07-22",
      eventType: "BIBLE_SCHOOL",
      words: { cohort: "AGE", meeting: "WORSHIP", group: "CLASS" },
    });
    await turnOnFeature(school.eventId, "groups");
    renderSetup(school.eventId);
    await startForm();
    await ensureSetup();
    // The setup has nothing to save yet.
    expect(await screen.findByRole("button", { name: "설정 저장" }, { timeout: 4000 })).toBeDisabled();
    const page = await listForms(school.eventId, { page: 0, size: 50 });
    const fields = (await getForm(school.eventId, page.items[0].formId)).fields;
    // 나이 is the base question already, so 나이·학년 is not asked again. The general consent is last.
    expect(fields.map((field) => field.label)).toEqual([
      "구분",
      "아이 이름",
      "보호자 전화",
      "나이",
      "성별",
      "보호자 이름",
      "보호자 관계",
      "알레르기나 복용약이 있나요?",
      "알레르기·복용약",
      "사진 촬영·게시 동의",
      "보호자로서 아이의 개인정보 수집·이용에 동의해요",
      "건강 정보 수집·이용에 동의해요",
      "개인정보 수집·이용에 동의해요",
    ]);
    const role = fields.find((field) => field.presetKey === "ROLE")!;
    expect(fields.find((field) => field.label === "보호자 이름")?.showWhen).toEqual({ fieldId: role.fieldId, optionIds: ["opt_participant"] });
    expect(fields.at(-1)?.description).toBe("적은 정보는 신청 접수와 행사 운영(반 배정, 현장 확인 등)에만 사용해요.");
  });

  it("starts from the picked example and swaps it for another until applications arrive (#1385)", async () => {
    await login({ userId: localUsers[0].userId });
    const retreat = await createEvent(localSpace.spaceId, {
      name: "겨울 수련회",
      startDate: "2027-02-25",
      endDate: "2027-02-27",
      eventType: "RETREAT",
    });
    renderSetup(retreat.eventId);
    fireEvent.click(await screen.findByRole("button", { name: "신청서 만들기" }, { timeout: 4000 }));
    const dialog = within(await screen.findByRole("dialog", { name: "신청서 예시" }));
    await dialog.findByRole("button", { name: /^쓰던 구글 폼 옮기기/ });
    expect(within(dialog.getByRole("list", { name: "예시" })).getAllByRole("button")).toHaveLength(6);
    // The preview answers like the real form and follows the picked example. Nothing is made yet.
    fireEvent.click(dialog.getByRole("button", { name: /^선택 특강과 티셔츠가 있는 수련회/ }));
    expect(dialog.getByRole("region", { name: "선택 특강과 티셔츠가 있는 수련회 미리보기" })).toHaveTextContent("듣고 싶은 특강을 골라 주세요");
    expect((await listForms(retreat.eventId, { page: 0, size: 50 })).items).toHaveLength(0);
    fireEvent.click(dialog.getByRole("button", { name: "확인" }));
    const list = await questionList();
    expect(await list.findByText("티셔츠 사이즈")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // The list and its switches come next, beside the participant's view.
    expect(screen.getByRole("region", { name: "참가자 화면 미리보기" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "신청서 예시 가져오기" }));
    fireEvent.click(await screen.findByRole("button", { name: /^각자 모이는 수련회/ }));
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    // The operator's questions go, so it asks once.
    const sure = within(await screen.findByRole("dialog", { name: "이 신청서로 바꿀까요?" }));
    expect(list.getByText("티셔츠 사이즈")).toBeInTheDocument();
    fireEvent.click(sure.getByRole("button", { name: "바꾸기" }));
    expect(await list.findByText("수련회장에 어떻게 가세요?")).toBeInTheDocument();
    expect(list.queryByText("티셔츠 사이즈")).not.toBeInTheDocument();
    cleanup();

    const formId = (await listForms(retreat.eventId, { page: 0, size: 50 })).items[0]!.formId;
    markSubmitted(retreat.eventId, formId);
    renderSetup(retreat.eventId);
    expect(await screen.findByRole("button", { name: "신청서 설정" }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "신청서 예시 가져오기" })).not.toBeInTheDocument();
  });

  it("makes the form out of an old Google form, and keeps what was read while asking to replace (DEC-175)", async () => {
    await login({ userId: localUsers[0].userId });
    const retreat = await createEvent(localSpace.spaceId, {
      name: "봄 수련회",
      startDate: "2027-04-01",
      endDate: "2027-04-03",
      eventType: "RETREAT",
    });
    renderSetup(retreat.eventId);
    fireEvent.click(await screen.findByRole("button", { name: "신청서 만들기" }, { timeout: 4000 }));
    fireEvent.click(await screen.findByRole("button", { name: /^쓰던 구글 폼 옮기기/ }));
    const read = screen.getByRole("button", { name: /AI로 질문 만들기/ });
    expect(read).toBeDisabled();
    const text = screen.getByLabelText("복사한 글");
    fireEvent.change(text, { target: { value: "실패" } });
    fireEvent.click(read);
    expect(await screen.findByText("질문을 만들지 못했어요.")).toBeInTheDocument();
    fireEvent.change(text, { target: { value: "없음" } });
    fireEvent.click(screen.getByRole("button", { name: /AI로 질문 만들기/ }));
    expect(await screen.findByText("질문을 찾지 못했어요.")).toBeInTheDocument();
    fireEvent.change(text, { target: { value: "이름 연락처 티셔츠" } });
    fireEvent.click(screen.getByRole("button", { name: /AI로 질문 만들기/ }));

    const list = within(await screen.findByRole("list", { name: "가져온 질문" }));
    const preview = () => screen.getByRole("region", { name: "가져온 신청서 미리보기" });
    expect(list.getByRole("checkbox", { name: /^이름/ })).toBeDisabled();
    expect(preview()).toHaveTextContent("티셔츠 사이즈");
    fireEvent.click(list.getByRole("checkbox", { name: /^티셔츠 사이즈/ }));
    expect(preview()).not.toHaveTextContent("티셔츠 사이즈");
    // The question it opens goes and comes back with it.
    fireEvent.click(list.getByRole("checkbox", { name: /^우리 교회 수련회는 처음/ }));
    expect(list.getByRole("checkbox", { name: /누구 소개로/ })).not.toBeChecked();
    fireEvent.click(list.getByRole("checkbox", { name: /^우리 교회 수련회는 처음/ }));
    expect(list.getByRole("checkbox", { name: /누구 소개로/ })).toBeChecked();
    // What was put in is still there to change.
    fireEvent.click(screen.getByRole("button", { name: "다시 넣기" }));
    expect(screen.getByLabelText("복사한 글")).toHaveValue("이름 연락처 티셔츠");
    expect((await listForms(retreat.eventId, { page: 0, size: 50 })).items).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /AI로 질문 만들기/ }));
    await screen.findByRole("list", { name: "가져온 질문" });
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), { timeout: 4000 });
    const formId = (await listForms(retreat.eventId, { page: 0, size: 50 })).items[0]!.formId;
    const saved = await getForm(retreat.eventId, formId);
    expect(saved.startNotice).toBe("회비는 5만 원이에요. 신청은 2월 14일까지 받아요.");
    expect(saved.fields.map((field) => field.label)).toEqual(expect.arrayContaining(["연락처", "셀", "티셔츠 사이즈", "듣고 싶은 선택 특강"]));

    fireEvent.click(screen.getByRole("button", { name: "신청서 예시 가져오기" }));
    fireEvent.click(await screen.findByRole("button", { name: /^쓰던 구글 폼 옮기기/ }));
    fireEvent.change(screen.getByLabelText("복사한 글"), { target: { value: "이름" } });
    fireEvent.click(screen.getByRole("button", { name: /AI로 질문 만들기/ }));
    await screen.findByRole("list", { name: "가져온 질문" });
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "이 신청서로 바꿀까요?" })).getByRole("button", { name: "닫기" }));
    expect(screen.getByRole("list", { name: "가져온 질문" })).toBeInTheDocument();
  }, 20_000);

  it("offers no import while the server has no AI", async () => {
    server.use(http.get("/api/v1/operator/form-import", () => Response.json({ available: false })));
    await login({ userId: localUsers[0].userId });
    const event = await createEvent(localSpace.spaceId, { name: "모임", startDate: "2027-04-01", endDate: "2027-04-01", eventType: "OTHER" });
    renderSetup(event.eventId);
    fireEvent.click(await screen.findByRole("button", { name: "신청서 만들기" }, { timeout: 4000 }));
    const list = within(await screen.findByRole("list", { name: "예시" }));
    expect(list.getByRole("button", { name: /^이름과 전화만 받는 모임/ })).toBeInTheDocument();
    expect(list.queryByRole("button", { name: /구글 폼/ })).not.toBeInTheDocument();
  });

  it("asks to make the questions before opening a form that has none (DEC-146)", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createForm(localEvent.eventId);
    renderSetup();
    await screen.findByRole("button", { name: "질문 만들기" }, { timeout: 4000 });
    fireEvent.click(screen.getByRole("button", { name: "미리보기" }));
    fireEvent.click(screen.getByRole("button", { name: "신청 열기" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("질문을 먼저 만들어 주세요.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "질문 만들기" }));
    expect(await (await questionList()).findByText("개인정보 수집·이용에 동의해요")).toBeInTheDocument();
    expect(screen.queryByText("질문을 먼저 만들어 주세요.")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "신청 열기" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "신청 열기" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "신청 열기" }));
    await waitFor(async () => expect((await getForm(localEvent.eventId, created.formId)).registration).toBe("OPEN"));
  });

  it("shows 소속 once on a 워크숍 and no vehicle timing on an 아웃리치 (DEC-146)", async () => {
    await login({ userId: localUsers[0].userId });
    const workshop = await createEvent(localSpace.spaceId, {
      name: "리더 워크숍",
      startDate: "2027-07-20",
      endDate: "2027-07-20",
      eventType: "WORKSHOP",
      words: { cohort: "AFFILIATION", meeting: "SESSION", group: "GROUP" },
    });
    renderSetup(workshop.eventId);
    await startForm();
    await ensureSetup();
    expect(await screen.findByRole("checkbox", { name: /^소속/ })).toBeChecked();
    expect(screen.getAllByRole("checkbox", { name: /소속/ })).toHaveLength(1);
    cleanup();

    const outreach = await createEvent(localSpace.spaceId, {
      name: "여름 아웃리치",
      startDate: "2027-07-22",
      endDate: "2027-07-23",
      eventType: "OUTREACH",
    });
    await turnOnFeature(outreach.eventId, "rides");
    renderSetup(outreach.eventId);
    await startForm();
    await ensureSetup();
    expect(await screen.findByRole("checkbox", { name: "단체 이동 차량" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /도착·출발 시점에 맞는 차량만/ })).not.toBeInTheDocument();
  });

  it("lists every bundle without a divider when none fits the event type", async () => {
    await login({ userId: localUsers[0].userId });
    await createForm(localEvent.eventId);
    renderSetup();
    fireEvent.click(await screen.findByRole("button", { name: "질문 묶음 추가" }, { timeout: 4000 }));
    const menu = screen.getByRole("menu", { name: "질문 묶음 추가" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.getAttribute("aria-label"))).toEqual(["보호자", "아이 정보", "해외"]);
    expect(within(menu).queryByRole("separator")).toBeNull();
  });

  it("asks for 보호자 동의 before opening a children's form without it (#1397)", async () => {
    await login({ userId: localUsers[0].userId });
    const camp = await createEvent(localSpace.spaceId, {
      name: "여름 캠프",
      startDate: "2027-07-22",
      endDate: "2027-07-24",
      eventType: "CAMP",
    });
    // Questions made from the card alone: a 캠프 with no 보호자 동의.
    await createSetForm(camp.eventId);
    renderSetup(camp.eventId);
    fireEvent.click(await screen.findByRole("button", { name: "신청 열기" }, { timeout: 4000 }));
    const ask = within(await screen.findByRole("dialog", { name: "보호자 동의가 없어요" }));
    expect(ask.getByText("만 14세 미만은 보호자 동의를 받아야 해요.")).toBeInTheDocument();

    // 그대로 열기 goes on to the usual question.
    fireEvent.click(ask.getByRole("button", { name: "그대로 열기" }));
    expect(await screen.findByRole("dialog", { name: "신청을 열까요?" })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "닫기" }));

    // 보호자 동의 넣기 adds the questions and goes on to open (#1440).
    fireEvent.click(screen.getByRole("button", { name: "신청 열기" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "보호자 동의가 없어요" })).getByRole("button", { name: "보호자 동의 넣기" }));
    expect(await screen.findByRole("dialog", { name: "신청을 열까요?" }, { timeout: 4000 })).toBeInTheDocument();
    const list = await questionList();
    expect(await list.findByText("보호자로서 아이의 개인정보 수집·이용에 동의해요", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(list.getByText("보호자 관계")).toBeInTheDocument();
  });

  it("opens 학생이 직접 신청하는 캠프 without asking: its applicants confirm they are 만 14세 이상 (#1440)", async () => {
    await login({ userId: localUsers[0].userId });
    const camp = await createEvent(localSpace.spaceId, {
      name: "여름 캠프",
      startDate: "2027-07-22",
      endDate: "2027-07-24",
      eventType: "CAMP",
    });
    renderSetup(camp.eventId);
    await startForm("학생이 직접 신청하는 캠프");
    expect(await (await questionList()).findByText("만 14세 이상이에요", {}, { timeout: 4000 })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "신청 열기" }));
    expect(await screen.findByRole("dialog", { name: "신청을 열까요?" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "보호자 동의가 없어요" })).not.toBeInTheDocument();
  });

  it("opens a 성경학교 that starts with the 보호자 questions without asking again (#1397)", async () => {
    await login({ userId: localUsers[0].userId });
    const school = await createEvent(localSpace.spaceId, {
      name: "겨울 성경학교",
      startDate: "2027-01-29",
      endDate: "2027-01-30",
      eventType: "BIBLE_SCHOOL",
    });
    renderSetup(school.eventId);
    await startForm();
    await waitFor(() => expect(screen.getByRole("button", { name: "신청 열기" })).toBeEnabled(), { timeout: 4000 });
    fireEvent.click(screen.getByRole("button", { name: "신청 열기" }));
    expect(await screen.findByRole("dialog", { name: "신청을 열까요?" })).toBeInTheDocument();
  });
});
