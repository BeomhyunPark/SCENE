import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { createForm, setAccepting } from "../mocks/formStore";
import { operatorRequests, setLifecycle } from "../mocks/operatorStore";
import { submitPublicApplication } from "../mocks/participantStore";
import { revokePermissions } from "../mocks/taskStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const MANAGER = localUsers[1].userId;

let saved: Blob[] = [];
let downloadName = "";

beforeEach(() => {
  saved = [];
  downloadName = "";
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn((blob: Blob) => {
      saved.push(blob);
      return "blob:applicants";
    }),
  });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    downloadName = this.download;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

function seedApplicants() {
  const form = createForm(EVENT, OWNER, { customLabel: "메모" });
  if ("code" in form) throw new Error(form.code);
  setLifecycle(EVENT, "ACTIVE", 1);
  const opened = setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
  if ("code" in opened) throw new Error(opened.code);
  const texts: Record<string, string>[] = [
    { 이름: "김하나", 전화: "010-1111-2222", 또래: "94", 메모: "=1+2" },
    { 이름: "박둘", 전화: "010-3333-4444", 또래: "95", 메모: '쉼표, "따옴표"\n줄바꿈' },
  ];
  for (const text of texts) {
    const answers = form.fields
      .filter((field) => text[field.label] !== undefined)
      .map((field) => ({ fieldId: field.fieldId, text: text[field.label] }));
    const submitted = submitPublicApplication(EVENT, form.formId, { answers, birthDate: "20050315" });
    if ("code" in submitted) throw new Error(submitted.code);
  }
}

function openApp() {
  return render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/participants`]}>
      <App />
    </MemoryRouter>,
  );
}


const BUTTON = "엑셀로 다운로드";

describe("참가현황 .xlsx download", () => {
  it("asks what it is for and a file password, then the server sends the screen's cells", async () => {
    seedApplicants();
    await login({ userId: OWNER });
    openApp();

    const button = await screen.findByRole("button", { name: BUTTON });
    expect(button).toBeEnabled();
    fireEvent.click(button);

    const dialog = await screen.findByRole("dialog", { name: "지금 보이는 명단을 다운로드할까요?" });
    expect(dialog).toHaveTextContent("2명");
    const action = within(dialog).getByRole("button", { name: "다운로드" });
    expect(action).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("용도"), { target: { value: "방 배정" } });
    fireEvent.change(within(dialog).getByLabelText("파일 암호"), { target: { value: "12345" } });
    expect(action).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("파일 암호"), { target: { value: "123456" } });
    expect(saved).toHaveLength(0);

    fireEvent.click(action);

    await waitFor(() => expect(saved).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
    expect(downloadName).toMatch(/_참가현황\.xlsx$/);
    const sent = operatorRequests.find((request) => request.url.endsWith("/applications/sheet"));
    const body = sent?.body as { purpose: string; password: string; header: string[]; rows: string[][]; applicationIds: string[] };
    expect(body.purpose).toBe("방 배정");
    expect(body.password).toBe("123456");
    expect(body.header).toContain("참가자");
    expect(body.rows.map((row) => row[body.header.indexOf("참가자")])).toEqual(["94 김하나", "95 박둘"]);
    expect(body.applicationIds).toHaveLength(2);
  });

  it("closes the confirmation without downloading", async () => {
    seedApplicants();
    await login({ userId: OWNER });
    openApp();

    fireEvent.click(await screen.findByRole("button", { name: BUTTON }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "닫기" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(saved).toHaveLength(0);
  });

  it("is hidden from an operator without DATA_EXPORT", async () => {
    seedApplicants();
    revokePermissions(localEvent.eventId, MANAGER, ["DATA_EXPORT"]);
    await login({ userId: MANAGER });
    openApp();

    expect(await screen.findByRole("region", { name: "신청자" })).toBeInTheDocument();
    await waitFor(() =>
      expect(operatorRequests.some((request) => request.url.includes(`/operators/${MANAGER}/permissions`))).toBe(true),
    );
    expect(screen.queryByRole("button", { name: BUTTON })).not.toBeInTheDocument();
  });

  it("shows to a MANAGER by default (DEC-079 Follow-up 2026-11-20)", async () => {
    seedApplicants();
    await login({ userId: MANAGER });
    openApp();

    expect(await screen.findByRole("button", { name: BUTTON })).toBeInTheDocument();
  });

  it("is not offered while nobody has applied", async () => {
    await login({ userId: OWNER });
    openApp();

    expect(await screen.findByRole("heading", { name: "아직 참가자가 없어요." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: BUTTON })).not.toBeInTheDocument();
  });

  it("is disabled when the search leaves nobody", async () => {
    seedApplicants();
    await login({ userId: OWNER });
    openApp();

    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "없는사람" } });
    expect(await screen.findByRole("button", { name: BUTTON })).toBeDisabled();
  });
});
