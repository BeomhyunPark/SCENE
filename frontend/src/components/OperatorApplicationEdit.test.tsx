import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { createForm, setAccepting } from "../mocks/formStore";
import { eventById, operatorRequests, setLifecycle } from "../mocks/operatorStore";
import { applicationRevisions, openParticipantSession, operatorReviseApplication, submitPublicApplication, tableApplications } from "../mocks/participantStore";
import { revokePermissions } from "../mocks/taskStore";
import { operatorFields } from "./operatorAnswers";
import { revisedByLabel } from "./revisionDiff";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 3000 };

function seed(names: string[]) {
  const form = createForm(EVENT, OWNER, {});
  if ("code" in form) throw new Error(form.code);
  setLifecycle(EVENT, "ACTIVE", 1);
  const opened = setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
  if ("code" in opened) throw new Error(opened.code);
  const nameField = form.fields.find((field) => field.label === "이름")!;
  const phoneField = form.fields.find((field) => field.label === "전화")!;
  const people = names.map((name, index) => {
    const submitted = submitPublicApplication(EVENT, form.formId, {
      answers: [
        { fieldId: nameField.fieldId, text: name },
        { fieldId: phoneField.fieldId, text: `010-1111-000${index}` },
      ],
      birthDate: "20050315",
    });
    if ("code" in submitted) throw new Error(submitted.code);
    return submitted;
  });
  // Applications close: the operator path still works (DEC-088 §2).
  setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: false });
  return { form, people };
}

function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("운영자 신청 고치기·직접 추가 (DEC-088, A12)", () => {
  it("edits the answers after applications close and keeps the operator on the revision", async () => {
    const { people } = seed(["김하나"]);
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/participants/${people[0].applicationId}`);

    fireEvent.click(await screen.findByRole("link", { name: "신청 고치기" }, WAIT));
    const name = await screen.findByLabelText(/^이름/, {}, WAIT);
    // #497: one lead line. Edits are still open for the participant, so the DEC-088 line shows.
    expect(screen.getByText("참가자가 직접 고칠 수 있으면 참가자에게 맡겨 주세요.")).toBeInTheDocument();
    expect(screen.queryByText("신청·수정을 닫은 뒤에도 고칠 수 있어요.")).not.toBeInTheDocument();
    fireEvent.change(name, { target: { value: "김두나" } });
    fireEvent.click(screen.getByRole("button", { name: "고친 내용 저장" }));

    expect(
      await screen.findByText("고친 내용을 저장했어요. 참가자에게 알림이 갔어요. 집계·조 편성·식수·숙소·엑셀 내려받기가 고친 값을 따라가요.", {}, WAIT),
    ).toBeInTheDocument();
    expect(operatorRequests.some((request) => request.method === "PUT" && request.url.endsWith("/answers"))).toBe(true);
    const current = tableApplications(EVENT)[0];
    expect(current.revision).toBe(2);
    expect(current.revisedBy).toBe("OPERATOR");
    expect(await screen.findByText("운영자 Local owner가 고침", {}, WAIT)).toBeInTheDocument();
    expect(applicationRevisions(EVENT, current.applicationId)?.[0]).toMatchObject({
      revisedBy: "OPERATOR",
      revisedByUserId: OWNER,
    });
  });

  it("says the operator can still edit once the participant's edits are closed (#497)", async () => {
    const { form, people } = seed(["김하나"]);
    setAccepting(EVENT, form.formId, OWNER, { acceptingEdits: false });
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/participants/${people[0].applicationId}/edit`);

    await screen.findByLabelText(/^이름/, {}, WAIT);
    expect(screen.getByText("신청·수정을 닫은 뒤에도 고칠 수 있어요.")).toBeInTheDocument();
    expect(screen.queryByText("참가자가 직접 고칠 수 있으면 참가자에게 맡겨 주세요.")).not.toBeInTheDocument();
  });

  it("does not ask to leave the edit to the participant once the event's last day is over (#906)", async () => {
    const { people } = seed(["김하나"]);
    eventById(EVENT)!.endDate = "2020-01-01";
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/participants/${people[0].applicationId}/edit`);

    await screen.findByLabelText(/^이름/, {}, WAIT);
    expect(screen.getByText("신청·수정을 닫은 뒤에도 고칠 수 있어요.")).toBeInTheDocument();
    expect(screen.queryByText("참가자가 직접 고칠 수 있으면 참가자에게 맡겨 주세요.")).not.toBeInTheDocument();
  });

  it("adds a participant with an optional birth date, refuses the same name and phone, takes a sibling", async () => {
    const { form } = seed(["김하나"]);
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/participants`);

    fireEvent.click(await screen.findByRole("link", { name: "참가자 추가" }, WAIT));
    fireEvent.change(await screen.findByLabelText(/^이름/, {}, WAIT), { target: { value: "현장손님" } });
    fireEvent.change(screen.getByLabelText(/^전화/), { target: { value: "010-2222-3333" } });
    // DEC-121 §8: the birth date is optional and checked before sending.
    fireEvent.change(screen.getByLabelText(/^생년월일/), { target: { value: "2010-02-30" } });
    fireEvent.click(screen.getByRole("button", { name: "참가자 추가" }));
    expect(await screen.findByText("생년월일을 다시 확인해 주세요.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^생년월일/), { target: { value: "2010.07.04" } });
    fireEvent.click(screen.getByRole("button", { name: "참가자 추가" }));

    expect(await screen.findByText("현장손님님을 추가했어요", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText(/이름·전화번호·생년월일로 들어와요/)).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toContain("20100704");
    const added = tableApplications(EVENT).find((row) => row.revisedBy === "OPERATOR")!;
    expect(added.revision).toBe(1);
    expect(added.addedByOperator).toBe(true);
    // The participant signs in with name, phone and that birth date.
    expect(openParticipantSession(EVENT, { name: "현장손님", phone: "010-2222-3333", birthDate: "20100704" })).toBeNull();

    // DEC-130: the same phone and name points at the existing application.
    fireEvent.click(screen.getByRole("button", { name: "한 명 더 추가" }));
    fireEvent.change(await screen.findByLabelText(/^이름/, {}, WAIT), { target: { value: "김 하나" } });
    fireEvent.change(screen.getByLabelText(/^전화/), { target: { value: "010-1111-0000" } });
    fireEvent.click(screen.getByRole("button", { name: "참가자 추가" }));
    expect(await screen.findByText(/같은 이름과 전화번호로 이미 신청한 사람이 있어요/, {}, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "그 신청 열기" })).toBeInTheDocument();
    expect(tableApplications(EVENT)).toHaveLength(2);
    // The same phone with another name is another person (a guardian's phone for a child).
    fireEvent.change(screen.getByLabelText(/^이름/), { target: { value: "김둘째" } });
    fireEvent.click(screen.getByRole("button", { name: "참가자 추가" }));
    expect(await screen.findByText("김둘째님을 추가했어요", {}, WAIT)).toBeInTheDocument();
    expect(tableApplications(EVENT)).toHaveLength(3);
    // #699: editing the added participant keeps the 직접 추가 mark; only the revision moves on.
    const nameField = form.fields.find((field) => field.label === "이름")!;
    const phoneField = form.fields.find((field) => field.label === "전화")!;
    const revised = operatorReviseApplication(
      EVENT,
      added.applicationId,
      {
        expectedRevision: 1,
        answers: [
          { fieldId: nameField.fieldId, text: "현장손님2" },
          { fieldId: phoneField.fieldId, text: "010-2222-3333" },
        ],
      },
      { userId: OWNER, displayName: null },
    );
    expect("status" in revised && revised.status).toBeFalsy();
    const edited = tableApplications(EVENT).find((row) => row.participantId === added.participantId)!;
    expect(edited.revision).toBe(2);
    expect(edited.addedByOperator).toBe(true);
    expect(tableApplications(EVENT).filter((row) => row.addedByOperator)).toHaveLength(2);
  });

  it("shows no edit button and no add link without PARTICIPANT_WRITE", async () => {
    const { people } = seed(["김하나"]);
    revokePermissions(EVENT, OWNER, ["PARTICIPANT_WRITE"]);
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/participants/${people[0].applicationId}`);
    expect(await screen.findByRole("heading", { name: "신청 내용" }, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("link", { name: "신청 고치기" })).not.toBeInTheDocument());
  });

  it("locks a withheld phone and keeps it while the rest is saved (#662)", async () => {
    const { people } = seed(["김하나"]);
    revokePermissions(EVENT, OWNER, ["PARTICIPANT_CONTACT_READ"]);
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/participants/${people[0].applicationId}`);

    fireEvent.click(await screen.findByRole("link", { name: "신청 고치기" }, WAIT));
    const name = await screen.findByLabelText(/^이름/, {}, WAIT);
    const phone = screen.getByLabelText("전화");
    expect(phone).toBeDisabled();
    expect(phone).toHaveValue("");
    expect(screen.getByText("연락처 보기 권한이 없어 그대로 두어요.")).toBeInTheDocument();
    fireEvent.change(name, { target: { value: "김두나" } });
    fireEvent.click(screen.getByRole("button", { name: "고친 내용 저장" }));

    expect(await screen.findByText(/고친 내용을 저장했어요/, {}, WAIT)).toBeInTheDocument();
    const current = tableApplications(EVENT)[0];
    expect(current.revision).toBe(2);
    // The phone was not sent and the participant still signs in with it.
    expect(openParticipantSession(EVENT, { name: "김두나", phone: "010-1111-0000", birthDate: "20050315" })).toBeNull();
  });

  it("leaves hidden and consent questions out and keeps only the name and phone required", () => {
    const base = { kind: "CUSTOM", label: "", position: 0, description: null, showWhen: null, presetKey: null, presetActive: null } as const;
    const fields = operatorFields([
      { ...base, fieldId: "n", systemKey: "NAME", answerType: "SHORT_TEXT", required: true, config: {}, hidden: false },
      { ...base, fieldId: "p", systemKey: "PHONE", answerType: "SHORT_TEXT", required: true, config: {}, hidden: false },
      { ...base, fieldId: "g", systemKey: null, answerType: "SINGLE_CHOICE", required: true, config: {}, hidden: false },
      { ...base, fieldId: "c", systemKey: null, answerType: "YES_NO", required: true, config: { style: "CONSENT" }, hidden: false },
      { ...base, fieldId: "h", systemKey: null, answerType: "SHORT_TEXT", required: false, config: {}, hidden: true },
    ]);
    expect(fields.map((field) => [field.fieldId, field.required])).toEqual([
      ["n", true],
      ["p", true],
      ["g", false],
    ]);
    expect(revisedByLabel("OPERATOR", 1, "김운영")).toBe("운영자 김운영이 추가");
    expect(revisedByLabel("OPERATOR", 3, null)).toBe("운영자가 고침");
    expect(revisedByLabel("PARTICIPANT", 2)).toBe("참가자가 고침");
    expect(revisedByLabel(null, 1)).toBe("처음 신청");
  });
});
