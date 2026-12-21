import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { seededParticipants, withdrawParticipant } from "../mocks/checkInStore";
import { createForm, setAccepting } from "../mocks/formStore";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { publish, readBoard, seedAssignment } from "../mocks/groupStore";
import { readNameTagTemplate, writeNameTagTemplate } from "../mocks/nameTagTemplateStore";
import { setLifecycle } from "../mocks/operatorStore";
import { submitPublicApplication } from "../mocks/participantStore";
import { revokePermissions } from "../mocks/taskStore";
import { chooseOption, optionLabels } from "../test/select";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

function id(name: string): string {
  return seededParticipants().find((item) => item.name === name)!.participantId;
}

/** 1조: 이수아(조장)·최예린. 2조: 김하늘(조장)·김하람(부조장)·박서준. The rest are in no group. */
function seedPublished() {
  const one = { groupId: "00000000-0000-4000-8000-00000000a001", name: "1조" };
  const two = { groupId: "00000000-0000-4000-8000-00000000a002", name: "2조" };
  const suas = seededParticipants().filter((item) => item.name === "이수아");
  seedAssignment(EVENT, suas[0].participantId, { ...one, leader: true });
  seedAssignment(EVENT, id("최예린"), { ...one, leader: false });
  seedAssignment(EVENT, id("김하늘"), { ...two, leader: true });
  seedAssignment(EVENT, id("김하람"), { ...two, leader: false, deputy: true });
  seedAssignment(EVENT, id("박서준"), { ...two, leader: false });
  const board = readBoard(EVENT, OWNER) as { boardVersion: number };
  publish(EVENT, OWNER, { expectedBoardVersion: board.boardVersion, confirmUnassigned: true });
}

/** A saved template: the role and the name on the front, a timetable on the back. */
function seedTemplate() {
  const result = writeNameTagTemplate(
    EVENT,
    OWNER,
    {
      schema: 1,
      card: { widthMm: 105, heightMm: 148 },
      front: {
        background: "#ffffff",
        elements: [
          { id: "role", type: "text", x: 5, y: 40, w: 95, h: 10, text: "{조 역할}", font: "gothic", size: 16, weight: 900, color: "#111111", letterSpacing: 0, lineHeight: 1.2, align: "center", fit: false },
          { id: "name", type: "text", x: 5, y: 55, w: 95, h: 30, text: "{이름}", font: "gothic", size: 60, weight: 900, color: "#111111", letterSpacing: 0.3, lineHeight: 1.1, align: "center", fit: true },
        ],
      },
      back: { background: "#ffffff", elements: [{ id: "tt", type: "timetable", x: 3, y: 3, w: 99, h: 142, size: 6, color: "#000000", startHour: 7, endHour: 26 }] },
    },
    0,
  );
  if ("status" in result) throw new Error(result.code);
}

function open() {
  return render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/participants/name-tags`]}>
      <App />
    </MemoryRouter>,
  );
}

function canvasText(): string {
  return screen.getByTestId("name-tag-canvas").textContent ?? "";
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("명찰 편집기 screen", () => {
  it("opens the saved template filled with the first participant and flips through real people", async () => {
    seedPublished();
    seedTemplate();
    await login({ userId: OWNER });
    open();

    await screen.findByTestId("name-tag-canvas", {}, WAIT);
    expect(canvasText()).toContain("1조 조장");
    expect(canvasText()).toContain("이수아");
    fireEvent.click(screen.getByRole("button", { name: "다음 참가자" }));
    expect(canvasText()).toContain("최예린");
    expect(canvasText()).not.toContain("조장");
    fireEvent.click(screen.getByRole("button", { name: "다음 참가자" }));
    fireEvent.click(screen.getByRole("button", { name: "다음 참가자" }));
    expect(canvasText()).toContain("2조 부조장");
  });

  it("points an empty 명찰 at 참가 신청 준비, and only the sentence without 신청서 권한 (#1295)", async () => {
    seedPublished();
    seededParticipants().forEach((item) => withdrawParticipant(EVENT, item.participantId));
    await login({ userId: OWNER });
    const view = open();
    fireEvent.click(await screen.findByRole("button", { name: "인쇄" }, WAIT));
    expect(await screen.findByText(/아직 신청한 사람이 없어요\./, {}, WAIT)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "참가 신청 준비" }, WAIT)).toHaveAttribute("href", `/events/${EVENT}/participants/setup`);
    view.unmount();
    revokePermissions(EVENT, OWNER, ["FORM_WRITE"]);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "인쇄" }, WAIT));
    expect(await screen.findByText("아직 신청한 사람이 없어요.", {}, WAIT)).toBeInTheDocument();
    // 권한은 명단보다 늦게 도착할 수 있다: 잠시 기다린 뒤에도 링크가 없어야 한다.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(screen.queryByRole("link", { name: "참가 신청 준비" })).not.toBeInTheDocument();
  });

  it("starts empty, adds elements and saves with the version", async () => {
    seedPublished();
    await login({ userId: OWNER });
    open();

    await screen.findByTestId("name-tag-canvas", {}, WAIT);
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "참가자 정보" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "이름" }));
    expect(canvasText()).toContain("이수아");
    expect(screen.getByText("저장 안 됨")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("저장했어요", {}, WAIT)).toBeInTheDocument();
    const stored = readNameTagTemplate(EVENT, OWNER);
    expect("version" in stored && stored.version).toBe(1);
    expect(JSON.stringify("template" in stored && stored.template)).toContain("{이름}");
  });

  it("says another operator saved first and reloads their version", async () => {
    seedPublished();
    await login({ userId: OWNER });
    open();
    await screen.findByTestId("name-tag-canvas", {}, WAIT);
    // Someone else saves while this screen holds version 0.
    seedTemplate();
    fireEvent.click(screen.getByRole("button", { name: "선" }));
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText(/다른 운영자가 먼저 저장했어요/, {}, WAIT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
    await waitFor(() => expect(canvasText()).toContain("1조 조장"));
  });

  it("prints A4 pages with backs, one group, by name", async () => {
    seedPublished();
    seedTemplate();
    const print = vi.fn();
    vi.stubGlobal("print", print);
    await login({ userId: OWNER });
    open();
    await screen.findByTestId("name-tag-canvas", {}, WAIT);
    fireEvent.click(screen.getByRole("button", { name: "인쇄" }));

    const total = seededParticipants().length;
    const sheets = Math.ceil(total / 4);
    expect(await screen.findByText(`${total}장 · A4 ${sheets * 2}쪽`)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "1쪽 앞면" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "1쪽 뒷면" })).getAllByRole("img")).toHaveLength(4);
    // 자르는 선: on the front only, and off with the switch.
    expect(within(screen.getByRole("region", { name: "1쪽 앞면" })).getByTestId("cut-guides")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "1쪽 뒷면" })).queryByTestId("cut-guides")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "자르는 선" }));
    expect(screen.queryByTestId("cut-guides")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "자르는 선" }));

    expect(optionLabels(screen.getByRole("combobox", { name: "조" }))).toEqual(["전체 조", "1조 2명", "2조 3명"]);
    chooseOption(screen.getByRole("combobox", { name: "조" }), "00000000-0000-4000-8000-00000000a002");
    chooseOption(screen.getByRole("combobox", { name: "정렬" }), "name");
    const front = screen.getByRole("region", { name: "1쪽 앞면" });
    expect(within(front).getAllByRole("img").map((img) => img.getAttribute("aria-label"))).toEqual(["김하늘 앞면", "김하람 앞면", "박서준 앞면"]);
    fireEvent.click(screen.getByRole("button", { name: "앞면만" }));
    expect(screen.getByText("3장 · A4 1쪽")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "1쪽 뒷면" })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "인쇄" }).at(-1)!);
    });
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  });

  it("leaves out withdrawn applications", async () => {
    seedPublished();
    withdrawParticipant(EVENT, id("박서준"));
    await login({ userId: OWNER });
    open();
    await screen.findByTestId("name-tag-canvas", {}, WAIT);
    fireEvent.click(screen.getByRole("button", { name: "인쇄" }));
    expect(screen.queryByRole("img", { name: "박서준 앞면" })).not.toBeInTheDocument();
  });

  it("opens an AI draft in the editor without saving it", async () => {
    seedPublished();
    await login({ userId: OWNER });
    open();
    await screen.findByTestId("name-tag-canvas", {}, WAIT);
    const button = await screen.findByRole("button", { name: "AI로 명찰 만들기" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: "AI로 명찰 만들기" });
    fireEvent.change(within(dialog).getByLabelText("테마(선택)"), { target: { value: "TOGETHER" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "AI로 초안 만들기" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: /굵은 포스터/ }, WAIT));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("AI 초안을 열었어요. 확인하고 저장해 주세요.")).toBeInTheDocument();
    expect(canvasText()).toContain("배경 이미지를 올려 주세요");
    expect(canvasText()).toContain("1조 조장");
    const stored = readNameTagTemplate(EVENT, OWNER);
    expect("version" in stored && stored.version).toBe(0);
    // One undo takes the draft away.
    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    expect(canvasText()).not.toContain("배경 이미지를 올려 주세요");
  });

  it("on a phone shows the preview and the print, not the editor", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    seedPublished();
    seedTemplate();
    await login({ userId: OWNER });
    open();
    expect(await screen.findByText("편집은 큰 화면에서 할 수 있어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByTestId("name-tag-canvas")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "저장" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "앞면 미리보기" })).toHaveTextContent("이수아");
    expect(screen.getByRole("button", { name: "인쇄" })).toBeInTheDocument();
  });

  it("says so, with no retry, when the operator may not read participants", async () => {
    seedPublished();
    revokePermissions(EVENT, OWNER, ["PARTICIPANT_READ"]);
    await login({ userId: OWNER });
    open();
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("명찰을 만들 권한이 없어요");
    expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
  });
});

describe("참가 현황의 명찰 버튼", () => {
  function openTable() {
    return render(
      <MemoryRouter initialEntries={[`/events/${EVENT}/participants`]}>
        <App />
      </MemoryRouter>,
    );
  }

  function oneApplicant() {
    const form = createForm(EVENT, OWNER, {});
    if ("code" in form) throw new Error(form.code);
    setLifecycle(EVENT, "ACTIVE", 1);
    const opened = setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
    if ("code" in opened) throw new Error(opened.code);
    const answers = form.fields
      .filter((field) => ["이름", "전화"].includes(field.label))
      .map((field) => ({ fieldId: field.fieldId, text: field.label === "이름" ? "김하나" : "010-1111-2222" }));
    const submitted = submitPublicApplication(EVENT, form.formId, { answers, birthDate: "20050315" });
    if ("code" in submitted) throw new Error(submitted.code);
  }

  it("sits in the tool group and opens the name-tag screen", async () => {
    oneApplicant();
    await login({ userId: OWNER });
    openTable();
    const group = await screen.findByRole("group", { name: "명단 도구" }, WAIT);
    expect(within(group).getByRole("link", { name: "명찰 만들기" })).toHaveAttribute("href", `/events/${EVENT}/participants/name-tags`);
  });

  it("is not there without PARTICIPANT_READ", async () => {
    oneApplicant();
    revokePermissions(EVENT, OWNER, ["PARTICIPANT_READ"]);
    await login({ userId: OWNER });
    openTable();
    // #1033: the table needs PARTICIPANT_READ too, so the whole roster says so instead.
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("참가자 명단을 볼 권한이 없어요.");
    expect(screen.queryByRole("link", { name: "명찰 만들기" })).not.toBeInTheDocument();
  });
});
