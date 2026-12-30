import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { admit, saveCapacity } from "../mocks/capacityStore";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { createForm, setAccepting } from "../mocks/formStore";
import { setLifecycle } from "../mocks/operatorStore";
import { lineEntry, submitPublicApplication, tableApplications } from "../mocks/participantStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;

function openForm() {
  const form = createForm(EVENT, OWNER, {});
  if ("code" in form) throw new Error(form.code);
  setLifecycle(EVENT, "ACTIVE", 1);
  const opened = setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
  if ("code" in opened) throw new Error(opened.code);
  return form;
}

/** Applies as the server does: after the application is in, the seat decides 확정 or 대기. */
function apply(form: ReturnType<typeof openForm>, name: string, phone: string) {
  const answers = form.fields
    .filter((field) => field.label === "이름" || field.label === "전화")
    .map((field) => ({ fieldId: field.fieldId, text: field.label === "이름" ? name : phone }));
  const submitted = submitPublicApplication(EVENT, form.formId, { answers, birthDate: "20050315" });
  if ("code" in submitted) throw new Error(submitted.code);
  const entry = lineEntry(EVENT, submitted.participantId)!;
  admit(EVENT, { participantId: submitted.participantId, ...entry }, tableApplications(EVENT).length - 1);
}

function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("정원과 대기 (DEC-158)", () => {
  it("sets the seats and the way from 신청서 설정", async () => {
    openForm();
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/participants/setup`);

    fireEvent.click(await screen.findByRole("button", { name: "정원 정하기" }));
    const dialog = await screen.findByRole("dialog", { name: "정원" });
    fireEvent.change(within(dialog).getByLabelText("몇 명까지"), { target: { value: "40" } });
    fireEvent.click(within(dialog).getByRole("radio", { name: /추첨/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));

    expect(await screen.findByText("40명 · 추첨")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "바꾸기", hidden: false })).toBeInTheDocument();
  });

  it("keeps the waiting out of the table and seats one from the 대기 list", async () => {
    const form = openForm();
    saveCapacity(EVENT, 1, "FIRST_COME", 0);
    apply(form, "김하나", "010-1111-2222");
    apply(form, "박둘", "010-3333-4444");
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/participants`);

    const table = await screen.findByRole("grid", { name: "신청자 명단" });
    expect(within(table).getAllByRole("row").slice(1, -1)).toHaveLength(1);
    expect(await screen.findByText("확정")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /대기 1/ }));
    const list = await screen.findByRole("region", { name: "대기 1명" });
    expect(within(list).getByText("박둘")).toBeInTheDocument();
    expect(within(list).getByText("대기 1번")).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: "확정하기" }));

    await waitFor(() => expect(within(table).getAllByRole("row").slice(1, -1)).toHaveLength(2));
    expect(screen.queryByRole("button", { name: /대기 1/ })).not.toBeInTheDocument();
  });

  it("draws a lottery once and says who drew", async () => {
    const form = openForm();
    saveCapacity(EVENT, 1, "LOTTERY", 0);
    apply(form, "김하나", "010-1111-2222");
    apply(form, "박둘", "010-3333-4444");
    await login({ userId: OWNER });
    openApp(`/events/${EVENT}/participants`);

    const bar = await screen.findByRole("region", { name: "정원" });
    expect(bar).toHaveTextContent("추첨 대기 2");
    fireEvent.click(within(bar).getByRole("button", { name: "뽑기" }));
    const dialog = await screen.findByRole("dialog", { name: "1명을 뽑을까요?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "뽑기" }));

    await waitFor(() => expect(screen.getByRole("region", { name: "정원" })).toHaveTextContent("뽑음"));
    expect(screen.getByRole("region", { name: "정원" })).toHaveTextContent("확정 1 / 1");
    expect(screen.queryByRole("button", { name: "뽑기" })).not.toBeInTheDocument();
  });

  it("tells a new applicant the seats are full", async () => {
    const form = openForm();
    saveCapacity(EVENT, 1, "FIRST_COME", 0);
    apply(form, "김하나", "010-1111-2222");
    openApp(`/apply/${EVENT}/${form.formId}`);

    expect(await screen.findByText("정원이 찼어요. 지금 신청하면 대기번호를 받아요.")).toBeInTheDocument();
  });
});
