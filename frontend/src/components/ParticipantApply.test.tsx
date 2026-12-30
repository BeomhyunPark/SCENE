import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { server } from "../mocks/server";
import { participantCardHandlers } from "../mocks/participantHomeTestHandlers";
import { qrPath } from "./qrPath";

const EVENT = localEvent.eventId;
const FORM = "00000000-0000-4000-8000-0000000000aa";
const NAME = "00000000-0000-4000-8000-0000000000b1";
const PHONE = "00000000-0000-4000-8000-0000000000b2";
const BIRTH = "20050315";
const SECRET = "hidden-server-detail";

function formResponse() {
  return {
    formId: FORM,
    fields: [
      { fieldId: NAME, kind: "SYSTEM", systemKey: "NAME", label: "이름", position: 0 },
      { fieldId: PHONE, kind: "SYSTEM", systemKey: "PHONE", label: "전화", position: 1 },
    ],
  };
}

function problem(status: number, code: string) {
  return HttpResponse.json(
    { type: "urn:scene:problem:test", title: code, status, detail: SECRET, code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

function enterBirth(value: string) {
  fireEvent.change(screen.getByLabelText(/^생년월일/), { target: { value } });
}

/** DEC-121 §2: the form opens after "카카오 없이 신청하기" on the start screen. */
async function withoutKakao() {
  fireEvent.click(await screen.findByRole("button", { name: "카카오 없이 신청하기" }));
}

function signedIn() {
  return HttpResponse.json({ participantId: "person-1", eventId: EVENT, spaceId: "space-1", name: "김" });
}

async function fillNameAndPhone() {
  fireEvent.change(await screen.findByLabelText(/^이름/), { target: { value: "김" } });
  fireEvent.change(screen.getByLabelText(/^전화/), { target: { value: "010-1234-5678" } });
}

async function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("participant apply", () => {
  beforeEach(() => {
    if (!navigator.clipboard) {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: vi.fn() },
      });
    }
    vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts with Kakao; without Kakao it asks the birth date once, sends it and is signed in right away", async () => {
    const posted: unknown[] = [];
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json({ applicationId: "app-1", participantId: "person-1", revision: 1, revised: false, completionNotice: null }, { status: 201 });
      }),
      http.get("/api/v1/participant/me", () => signedIn()),
      ...participantCardHandlers(),
    );
    await openApp(`/apply/${EVENT}/${FORM}`);
    // Kakao first: a plain link to the server's Kakao start, no questions yet.
    expect(await screen.findByRole("link", { name: "카카오로 신청하기" })).toHaveAttribute(
      "href",
      `/api/v1/public/events/${EVENT}/kakao`,
    );
    expect(screen.queryByLabelText(/^이름/)).not.toBeInTheDocument();
    await withoutKakao();
    await fillNameAndPhone();

    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByText("생년월일 8자리를 넣어 주세요. 예: 20050315")).toBeInTheDocument();
    enterBirth("20050230");
    expect(screen.getByText("생년월일을 다시 확인해 주세요.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(posted).toEqual([]);

    // Dots are fine: only the digits are kept.
    enterBirth("2005.03.15");
    expect(screen.getByLabelText(/^생년월일/)).toHaveValue(BIRTH);
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByRole("heading", { name: "신청했어요" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "안내" })).not.toBeInTheDocument();
    const address = screen.getByRole("textbox", { name: "참가 주소" });
    expect(address).toHaveValue(`${window.location.origin}/participate/${EVENT}`);
    expect(screen.getByText("다음에는 아래 주소에서 이름, 전화번호, 생년월일로 들어와요.")).toBeInTheDocument();
    expect(posted).toEqual([{ birthDate: BIRTH, answers: [{ fieldId: NAME, text: "김" }, { fieldId: PHONE, text: "010-1234-5678" }] }]);
    expect(document.body.textContent ?? "").not.toContain(BIRTH);
    // Answers were kept on the device while typing (#1420), never the birth date, and gone after submit.
    expect(setItem.mock.calls.every(([, value]) => !String(value).includes(BIRTH))).toBe(true);
    expect(Object.keys(window.localStorage).filter((key) => key.startsWith("scene.applyDraft."))).toEqual([]);

    // The submit response opened the session, so the participant page is already signed in.
    fireEvent.click(screen.getByRole("link", { name: "내 신청 보기" }));
    expect(await screen.findByText("김님, 참가 신청을 마쳤어요.")).toBeInTheDocument();
  });

  it("submits as the Kakao account after Kakao, and sends back to Kakao when the check ran out", async () => {
    const posted: unknown[] = [];
    let expired = false;
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", async ({ request }) => {
        posted.push(await request.json());
        if (expired) return problem(401, "AUTHENTICATION_REQUIRED");
        return HttpResponse.json({ applicationId: "app-1", participantId: "person-1", revision: 1, revised: false, completionNotice: null }, { status: 201 });
      }),
    );
    await openApp(`/apply/${EVENT}/${FORM}?kakao=1`);
    await fillNameAndPhone();
    expect(screen.queryByLabelText(/^생년월일/)).not.toBeInTheDocument();
    expired = true;
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByText("카카오 확인 시간이 지났어요. 카카오로 다시 확인해 주세요.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "카카오로 다시 확인하기" })).toHaveAttribute("href", `/api/v1/public/events/${EVENT}/kakao`);
    expect(screen.getByLabelText(/^이름/)).toHaveValue("김");
    expect(posted).toEqual([{ kakao: true, answers: [{ fieldId: NAME, text: "김" }, { fieldId: PHONE, text: "010-1234-5678" }] }]);
  });

  it("keeps typed answers on the device when the window closes, without consent ticks, and forgets them after submit (#1420)", async () => {
    const CONSENT = "00000000-0000-4000-8000-0000000000b3";
    const MEAL = "00000000-0000-4000-8000-0000000000b4";
    const fields = (withMeal: boolean) => ({
      formId: FORM,
      fields: [
        ...formResponse().fields,
        ...(withMeal
          ? [{ fieldId: MEAL, kind: "CUSTOM", systemKey: null, label: "식사", position: 2, description: null, showWhen: null, hidden: false, required: false, answerType: "SHORT_TEXT", config: {} }]
          : []),
        { fieldId: CONSENT, kind: "CUSTOM", systemKey: null, presetKey: "CONSENT", label: "개인정보 수집에 동의해요", position: 3, description: null, showWhen: null, hidden: false, required: true, answerType: "YES_NO", config: { style: "CONSENT" } },
      ],
    });
    let withMeal = true;
    const posted: unknown[] = [];
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(fields(withMeal))),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json({ applicationId: "app-1", participantId: "person-1", revision: 1, revised: false, completionNotice: null }, { status: 201 });
      }),
    );
    const first = await openApp(`/apply/${EVENT}/${FORM}?kakao=1`);
    await fillNameAndPhone();
    fireEvent.change(screen.getByLabelText(/^식사/), { target: { value: "채식" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /개인정보 수집에 동의해요/ }));
    first.unmount();

    // Opened again from the chat, after the operator took the 식사 question out.
    withMeal = false;
    const second = await openApp(`/apply/${EVENT}/${FORM}?kakao=1`);
    expect(await screen.findByLabelText(/^이름/)).toHaveValue("김");
    expect(screen.getByLabelText(/^전화/)).toHaveValue("010-1234-5678");
    expect(screen.queryByLabelText(/^식사/)).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /개인정보 수집에 동의해요/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /개인정보 수집에 동의해요/ }));
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByRole("heading", { name: "신청했어요" })).toBeInTheDocument();
    expect(posted).toHaveLength(1);
    second.unmount();

    await openApp(`/apply/${EVENT}/${FORM}?kakao=1`);
    expect(await screen.findByLabelText(/^이름/)).toHaveValue("");
  });

  it("says the next way in is Kakao after a Kakao submit", async () => {
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", () =>
        HttpResponse.json({ applicationId: "app-1", participantId: "person-1", revision: 1, revised: false, completionNotice: null }, { status: 201 }),
      ),
    );
    await openApp(`/apply/${EVENT}/${FORM}?kakao=1`);
    await fillNameAndPhone();
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByText("다음에는 아래 주소에서 카카오로 들어와요.")).toBeInTheDocument();
  });

  it("applies for one more person with the same phone after a submit, without Kakao (DEC-130)", async () => {
    const posted: unknown[] = [];
    let applyAsked = 0;
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json(
          { applicationId: `app-${posted.length}`, participantId: `person-${posted.length}`, revision: 1, revised: false, completionNotice: null },
          { status: 201 },
        );
      }),
      http.post("/api/v1/participant/people/apply", () => {
        applyAsked += 1;
        return HttpResponse.json({ formId: FORM, kakao: false });
      }),
    );
    await openApp(`/apply/${EVENT}/${FORM}`);
    await withoutKakao();
    await fillNameAndPhone();
    enterBirth(BIRTH);
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    fireEvent.click(await screen.findByRole("button", { name: "한 명 더 신청하기" }));
    // A fresh form: the phone stays, the name and birth date are the next person's.
    expect(await screen.findByLabelText(/^전화/)).toHaveValue("010-1234-5678");
    expect(screen.getByLabelText(/^이름/)).toHaveValue("");
    expect(screen.getByLabelText(/^생년월일/)).toHaveValue("");
    fireEvent.change(screen.getByLabelText(/^이름/), { target: { value: "김둘째" } });
    enterBirth("20150101");
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByRole("heading", { name: "신청했어요" })).toBeInTheDocument();
    expect(posted[1]).toEqual({ birthDate: "20150101", answers: [{ fieldId: NAME, text: "김둘째" }, { fieldId: PHONE, text: "010-1234-5678" }] });
    expect(applyAsked).toBe(0);
  });

  it("keeps the guardian's answers for the next child, not the child's own (#1298)", async () => {
    const posted: unknown[] = [];
    const text = (fieldId: string, label: string, position: number) => ({
      fieldId,
      kind: "CUSTOM",
      systemKey: null,
      label,
      position,
      answerType: "SHORT_TEXT",
      required: false,
      description: null,
      config: { maxLength: 100, format: "NONE", placeholder: null },
      showWhen: null,
      hidden: false,
    });
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () =>
        HttpResponse.json({
          formId: FORM,
          fields: [...formResponse().fields, text("g1", "보호자 이름", 2), text("c1", "알레르기·복용약", 3)],
        }),
      ),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json(
          { applicationId: `app-${posted.length}`, participantId: `person-${posted.length}`, revision: 1, revised: false, completionNotice: null },
          { status: 201 },
        );
      }),
      http.post("/api/v1/participant/people/apply", () => HttpResponse.json({ formId: FORM, kakao: true })),
    );
    await openApp(`/apply/${EVENT}/${FORM}?kakao=1`);
    await fillNameAndPhone();
    fireEvent.change(screen.getByLabelText(/^보호자 이름/), { target: { value: "김엄마" } });
    fireEvent.change(screen.getByLabelText(/^알레르기/), { target: { value: "땅콩" } });
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    fireEvent.click(await screen.findByRole("button", { name: "한 명 더 신청하기" }));
    expect(await screen.findByLabelText(/^전화/)).toHaveValue("010-1234-5678");
    expect(screen.getByLabelText(/^보호자 이름/)).toHaveValue("김엄마");
    expect(screen.getByLabelText(/^알레르기/)).toHaveValue("");
    expect(screen.getByLabelText(/^이름/)).toHaveValue("");
  });

  it("asks for a fresh Kakao check from the session before one more Kakao person (DEC-130)", async () => {
    const posted: unknown[] = [];
    let applyAsked = 0;
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json({ applicationId: "app-1", participantId: "person-1", revision: 1, revised: false, completionNotice: null }, { status: 201 });
      }),
      http.post("/api/v1/participant/people/apply", () => {
        applyAsked += 1;
        return applyAsked === 1 ? HttpResponse.json({ formId: FORM, kakao: true }) : problem(409, "FORM_CLOSED");
      }),
    );
    await openApp(`/apply/${EVENT}/${FORM}?kakao=1`);
    await fillNameAndPhone();
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    fireEvent.click(await screen.findByRole("button", { name: "한 명 더 신청하기" }));
    expect(await screen.findByLabelText(/^전화/)).toHaveValue("010-1234-5678");
    expect(screen.queryByLabelText(/^생년월일/)).not.toBeInTheDocument();
    expect(applyAsked).toBe(1);
    fireEvent.change(screen.getByLabelText(/^이름/), { target: { value: "김둘째" } });
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByRole("heading", { name: "신청했어요" })).toBeInTheDocument();
    expect(posted[1]).toEqual({ kakao: true, answers: [{ fieldId: NAME, text: "김둘째" }, { fieldId: PHONE, text: "010-1234-5678" }] });
    // Applications closed in the meantime: one line, the done screen stays.
    fireEvent.click(screen.getByRole("button", { name: "한 명 더 신청하기" }));
    expect(await screen.findByText("지금은 신청을 받지 않아요.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "신청했어요" })).toBeInTheDocument();
  });

  it("shows the start notice as plain text before the Kakao button and above the questions (#1374)", async () => {
    const notice = "회비 3만원\n<b>1월 10일</b>까지";
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () =>
        HttpResponse.json({ ...formResponse(), startNotice: notice }),
      ),
    );
    await openApp(`/apply/${EVENT}/${FORM}`);
    expect((await screen.findByText(/회비 3만원/)).textContent).toBe(notice);
    fireEvent.click(screen.getByRole("button", { name: "카카오 없이 신청하기" }));
    const name = await screen.findByLabelText(/^이름/);
    expect(screen.getByText(/회비 3만원/).compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no start notice when there is none", async () => {
    server.use(http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())));
    await openApp(`/apply/${EVENT}/${FORM}`);
    await screen.findByRole("button", { name: "카카오 없이 신청하기" });
    expect(screen.queryByRole("heading", { name: "안내" })).not.toBeInTheDocument();
  });

  it("shows the completion notice from the submit response as plain text", async () => {
    const notice = "참가비 3만원\n<a href=\"https://evil.example\">신한 110-000</a>\nhttps://example.com/pay";
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", () =>
        HttpResponse.json(
          { applicationId: "app-1", participantId: "person-1", revision: 1, revised: false, completionNotice: notice },
          { status: 201 },
        ),
      ),
    );
    await openApp(`/apply/${EVENT}/${FORM}?kakao=1`);
    fireEvent.change(await screen.findByLabelText(/^이름/), { target: { value: "김" } });
    fireEvent.change(screen.getByLabelText(/^전화/), { target: { value: "010-1234-5678" } });
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    const region = await screen.findByRole("region", { name: "안내" });
    const text = region.querySelector("p");
    expect(text?.textContent).toBe(notice);
    expect(region.querySelector("a")).toBeNull();
  });

  it("answers typed and conditional questions and sends typed values", async () => {
    const posted: unknown[] = [];
    const custom = (fieldId: string, position: number, rest: Record<string, unknown>) => ({
      fieldId,
      kind: "CUSTOM",
      systemKey: null,
      position,
      description: null,
      showWhen: null,
      hidden: false,
      required: false,
      ...rest,
    });
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () =>
        HttpResponse.json({
          formId: FORM,
          fields: [
            ...formResponse().fields,
            custom("f-attend", 2, {
              label: "참석 방식",
              answerType: "SINGLE_CHOICE",
              required: true,
              config: {
                options: [
                  { optionId: "o-full", label: "전체", group: null, hidden: false, showWhen: null },
                  { optionId: "o-part", label: "부분", group: null, hidden: false, showWhen: null },
                ],
                allowOther: false,
                display: "BUTTONS",
              },
            }),
            custom("f-arrive", 3, {
              label: "도착 예정 시각",
              answerType: "DATE",
              required: true,
              config: { includeTime: true, min: null, max: null },
              showWhen: { fieldId: "f-attend", optionIds: ["o-part"] },
            }),
            custom("f-meal", 4, {
              label: "식사",
              answerType: "MULTI_CHOICE",
              config: {
                options: [
                  { optionId: "o-lunch", label: "점심", group: "1월 22일", hidden: false, showWhen: null },
                  { optionId: "o-dinner", label: "저녁", group: "1월 22일", hidden: false, showWhen: null },
                ],
                allowOther: false,
                minSelect: 0,
                maxSelect: null,
              },
            }),
            custom("f-consent", 5, {
              label: "개인정보 수집에 동의합니다",
              answerType: "YES_NO",
              required: true,
              config: { style: "CONSENT", yesLabel: null, noLabel: null },
            }),
          ],
        }),
      ),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json({ applicationId: "app-1", participantId: "person-1", revision: 1, revised: false, completionNotice: null }, { status: 201 });
      }),
    );
    await openApp(`/apply/${EVENT}/${FORM}?kakao=1`);
    fireEvent.change(await screen.findByLabelText(/^이름/), { target: { value: "김" } });
    fireEvent.change(screen.getByLabelText(/^전화/), { target: { value: "010-1234-5678" } });
    expect(screen.queryByLabelText(/^도착 예정 시각/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "부분" }));
    expect(screen.getByLabelText(/^도착 예정 시각/)).toBeInTheDocument();
    expect(screen.getByText("1월 22일")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByText("답하지 않았거나 확인이 필요한 질문이 있어요.")).toBeInTheDocument();
    expect(screen.getByText("동의해야 신청할 수 있어요.")).toBeInTheDocument();
    expect(posted).toEqual([]);

    fireEvent.change(screen.getByLabelText(/^도착 예정 시각/), { target: { value: "2027-01-22T19:30" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "저녁" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /개인정보 수집에 동의합니다/ }));
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    await screen.findByRole("heading", { name: "신청했어요" });
    expect(posted).toEqual([
      {
        kakao: true,
        answers: [
          { fieldId: NAME, text: "김" },
          { fieldId: PHONE, text: "010-1234-5678" },
          { fieldId: "f-attend", value: { optionId: "o-part" } },
          { fieldId: "f-arrive", value: { dateTime: "2027-01-22T19:30" } },
          { fieldId: "f-meal", value: { optionIds: ["o-dinner"] } },
          { fieldId: "f-consent", value: { value: true } },
        ],
      },
    ]);
  });

  it("tells an applied phone with another birth date that it already applied", async () => {
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", () => problem(409, "APPLICATION_ALREADY_EXISTS")),
    );
    await openApp(`/apply/${EVENT}/${FORM}`);
    await withoutKakao();
    await fillNameAndPhone();
    enterBirth(BIRTH);
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByText(/이 이름과 전화번호로 이미 신청했어요/)).toBeInTheDocument();
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });

  it("sends an application once when its answer is lost, so a stored one is not refused as a second (#1030)", async () => {
    let posts = 0;
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())),
      // The first one is stored and its answer is lost; one more would be a resubmit with edits closed.
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", () => {
        posts += 1;
        return posts === 1 ? HttpResponse.error() : problem(409, "EDITS_CLOSED");
      }),
    );
    await openApp(`/apply/${EVENT}/${FORM}`);
    await withoutKakao();
    await fillNameAndPhone();
    enterBirth(BIRTH);
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByText("신청하지 못했어요. 잠시 후 다시 시도해 주세요.", {}, { timeout: 3000 })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(posts).toBe(1);
    expect(screen.queryByText(/지금은 신청을 수정할 수 없어요/)).not.toBeInTheDocument();
  });

  it("says the application was edited when the same phone and birth date apply again", async () => {
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())),
      http.post("/api/v1/public/events/:eventId/forms/:formId/applications", () =>
        HttpResponse.json({ applicationId: "app-2", participantId: "person-1", revision: 2, revised: true, completionNotice: null }),
      ),
    );
    await openApp(`/apply/${EVENT}/${FORM}`);
    await withoutKakao();
    await fillNameAndPhone();
    enterBirth(BIRTH);
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByRole("heading", { name: "신청을 수정했어요" })).toBeInTheDocument();
  });

  it("signs in with Kakao, or without Kakao with name, phone and birth date", async () => {
    const posted: unknown[] = [];
    let inside = false;
    server.use(
      http.get("/api/v1/participant/me", () => (inside ? signedIn() : problem(401, "AUTHENTICATION_REQUIRED"))),
      http.post("/api/v1/public/events/:eventId/participant-sessions", async ({ request }) => {
        posted.push(await request.json());
        inside = true;
        return new HttpResponse(null, { status: 204 });
      }),
      http.post("/api/v1/participant/auth/logout", () => {
        inside = false;
        return new HttpResponse(null, { status: 204 });
      }),
      ...participantCardHandlers(),
    );
    await openApp(`/participate/${EVENT}`);
    expect(await screen.findByRole("heading", { name: "들어가기" })).toBeInTheDocument();
    expect(screen.queryByText(/링크/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "카카오로 들어가기" })).toHaveAttribute("href", `/api/v1/public/events/${EVENT}/kakao`);
    expect(screen.queryByLabelText("이름")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "카카오 없이 들어가기" }));
    fireEvent.click(screen.getByRole("button", { name: "들어가기" }));
    expect(screen.getByText("이름, 전화번호, 생년월일을 모두 넣어 주세요.")).toBeInTheDocument();
    expect(posted).toEqual([]);
    fireEvent.change(screen.getByLabelText("이름"), { target: { value: " 김 " } });
    fireEvent.change(screen.getByLabelText("전화번호"), { target: { value: "010-1234-5678" } });
    fireEvent.change(screen.getByLabelText("생년월일"), { target: { value: "2005-03-15" } });
    fireEvent.click(screen.getByRole("button", { name: "들어가기" }));
    expect(await screen.findByText("김님, 참가 신청을 마쳤어요.")).toBeInTheDocument();
    expect(posted).toEqual([{ name: "김", phone: "010-1234-5678", birthDate: BIRTH }]);
    fireEvent.click(screen.getByRole("link", { name: "내 정보" }));
    fireEvent.click(await screen.findByRole("button", { name: "로그아웃" }));
    expect(await screen.findByRole("heading", { name: "나갔어요" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "카카오로 들어가기" })).toBeInTheDocument();
  });

  it("gives one message for any wrong part and says how long a lock lasts", async () => {
    let attempt = 0;
    server.use(
      http.get("/api/v1/participant/me", () => problem(401, "AUTHENTICATION_REQUIRED")),
      http.post("/api/v1/public/events/:eventId/participant-sessions", () => {
        attempt += 1;
        if (attempt === 1) return problem(401, "PARTICIPANT_LOGIN_FAILED");
        return HttpResponse.json(
          { type: "urn:scene:problem:test", title: "x", status: 429, detail: SECRET, code: "PARTICIPANT_LOGIN_LOCKED", retryAfterSeconds: 600 },
          { status: 429, headers: { "Content-Type": "application/problem+json" } },
        );
      }),
    );
    await openApp(`/participate/${EVENT}`);
    fireEvent.click(await screen.findByRole("button", { name: "카카오 없이 들어가기" }));
    fireEvent.change(screen.getByLabelText("이름"), { target: { value: "김" } });
    fireEvent.change(screen.getByLabelText("전화번호"), { target: { value: "010-1234-5678" } });
    fireEvent.change(screen.getByLabelText("생년월일"), { target: { value: "20050316" } });
    fireEvent.click(screen.getByRole("button", { name: "들어가기" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("이름, 전화번호, 생년월일을 다시 확인해 주세요.");
    fireEvent.click(screen.getByRole("button", { name: "들어가기" }));
    expect(await screen.findByText(/10분 뒤에 다시 시도해 주세요/)).toBeInTheDocument();
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });

  it("says in one line why Kakao did not bring the person in", async () => {
    server.use(http.get("/api/v1/participant/me", () => problem(401, "AUTHENTICATION_REQUIRED")));
    const first = await openApp(`/participate/${EVENT}?kakao=not_found`);
    expect(await screen.findByRole("alert")).toHaveTextContent("이 카카오 계정으로 낸 신청이 없어요.");
    first.unmount();
    const second = await openApp(`/participate/${EVENT}?kakao=failed`);
    expect(await screen.findByRole("alert")).toHaveTextContent("카카오 로그인을 마치지 못했어요. 다시 해 주세요.");
    second.unmount();
    // Kakao not set up on the server: the form without Kakao is already open.
    await openApp(`/participate/${EVENT}?kakao=unavailable`);
    expect(await screen.findByRole("alert")).toHaveTextContent("지금은 카카오로 들어갈 수 없어요.");
    expect(screen.getByLabelText("생년월일")).toBeInTheDocument();
  });

  it("tells a participant with the right details that the event is over", async () => {
    server.use(
      http.get("/api/v1/participant/me", () => problem(401, "AUTHENTICATION_REQUIRED")),
      http.post("/api/v1/public/events/:eventId/participant-sessions", () => problem(409, "EVENT_ENDED")),
    );
    await openApp(`/participate/${EVENT}`);
    fireEvent.click(await screen.findByRole("button", { name: "카카오 없이 들어가기" }));
    fireEvent.change(screen.getByLabelText("이름"), { target: { value: "김" } });
    fireEvent.change(screen.getByLabelText("전화번호"), { target: { value: "010-1234-5678" } });
    fireEvent.change(screen.getByLabelText("생년월일"), { target: { value: BIRTH } });
    fireEvent.click(screen.getByRole("button", { name: "들어가기" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("행사가 끝나 더 들어올 수 없어요.");
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });

  it("shows a closed form without the problem detail", async () => {
    server.use(http.get("/api/v1/public/events/:eventId/forms/:formId", () => problem(409, "FORM_CLOSED")));
    await openApp(`/apply/${EVENT}/${FORM}`);
    expect(await screen.findByRole("heading", { name: "신청을 받지 않아요" })).toBeInTheDocument();
    expect(screen.getByText("지금은 신청을 받지 않아요.")).toBeInTheDocument();
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });

  it("says in one line when a reserved form opens (DEC-095)", async () => {
    server.use(
      http.get("/api/v1/public/events/:eventId/forms/:formId", () =>
        HttpResponse.json(
          { type: "urn:scene:problem:test", title: "FORM_CLOSED", status: 409, detail: SECRET, code: "FORM_CLOSED", opensAt: "2026-12-15T09:00:00+09:00" },
          { status: 409, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    );
    await openApp(`/apply/${EVENT}/${FORM}`);
    expect(await screen.findByRole("heading", { name: "아직 신청 전이에요" })).toBeInTheDocument();
    expect(screen.getByText("12월 15일 (화) 오전 9:00에 신청이 열려요.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });

  it("lets an operator copy the one short address and its QR, with no key in it (#555, A14)", async () => {
    await login({ userId: localUsers[0].userId });
    await openApp(`/events/${EVENT}/participants`);
    // #497: the address opens from 주소·QR as a read-only label-value row, not an input box.
    fireEvent.click(await screen.findByRole("button", { name: "주소·QR" }));
    const dialog = screen.getByRole("dialog", { name: "주소·QR" });
    const shown = await within(dialog).findByTestId("entry-address");
    const address = shown.textContent ?? "";
    expect(address).toMatch(new RegExp(`^${window.location.origin}/e/[2-9A-HJKMNP-Z]{6}$`));
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "참가 주소 복사" }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(address);
    // The QR is the same address, drawn by the same qrPath as every other QR.
    const qr = within(dialog).getByRole("img", { name: "참가 주소 QR" });
    expect(qr.querySelector("path")?.getAttribute("d")).toBe(qrPath(address).d);
    expect(within(dialog).getByRole("button", { name: "참가 주소 QR 복사" })).toBeInTheDocument();
    // The address is there before applications open: it opens the sign-in until then.
    expect(within(dialog).queryByText(/신청을 열면/)).not.toBeInTheDocument();
  });
  describe("the one short address /e/{code} (#555)", () => {
    const CODE = "K7Q2MX";

    function entry(formId: string | null) {
      return http.get("/api/v1/public/entries/:code", ({ params }) =>
        String(params.code) === CODE ? HttpResponse.json({ eventId: EVENT, formId }) : problem(404, "RESOURCE_NOT_FOUND"),
      );
    }

    it("opens the apply form while applications are open, links people who applied, and shows the short address after", async () => {
      let inside = false;
      server.use(
        entry(FORM),
        http.get("/api/v1/participant/me", () => (inside ? signedIn() : problem(401, "AUTHENTICATION_REQUIRED"))),
        http.get("/api/v1/public/events/:eventId/forms/:formId", () => HttpResponse.json(formResponse())),
        http.post("/api/v1/public/events/:eventId/forms/:formId/applications", () => {
          inside = true;
          return HttpResponse.json({ applicationId: "app-1", participantId: "person-1", revision: 1, revised: false, completionNotice: null }, { status: 201 });
        }),
        ...participantCardHandlers(),
      );
      await openApp(`/e/${CODE}`);
      expect(await screen.findByRole("heading", { name: "참가 신청" })).toBeInTheDocument();
      expect(await screen.findByRole("link", { name: "들어가기" })).toHaveAttribute("href", `/participate/${EVENT}`);
      await withoutKakao();
      await fillNameAndPhone();
      enterBirth(BIRTH);
      fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
      expect(await screen.findByRole("heading", { name: "신청했어요" })).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "참가 주소" })).toHaveValue(`${window.location.origin}/e/${CODE}`);
    });

    it("opens the sign-in once applications are closed", async () => {
      server.use(entry(null), http.get("/api/v1/participant/me", () => problem(401, "AUTHENTICATION_REQUIRED")));
      await openApp(`/e/${CODE}`);
      expect(await screen.findByRole("heading", { name: "들어가기" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "참가 신청" })).not.toBeInTheDocument();
    });

    it("takes someone already in this event to their home, even while applications are open", async () => {
      server.use(entry(FORM), http.get("/api/v1/participant/me", () => signedIn()), ...participantCardHandlers());
      await openApp(`/e/${CODE}`);
      expect(await screen.findByText("김님, 참가 신청을 마쳤어요.")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "참가 신청" })).not.toBeInTheDocument();
    });

    it("says so for a code no event has, without the server's detail", async () => {
      server.use(entry(FORM));
      await openApp("/e/ZZZZZZ");
      expect(await screen.findByRole("heading", { name: "주소를 찾을 수 없어요" })).toBeInTheDocument();
      expect(document.body.textContent ?? "").not.toContain(SECRET);
    });
  });
});
