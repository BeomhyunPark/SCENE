import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../App";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { createForm, setAccepting } from "../../mocks/formStore";
import { setLifecycle } from "../../mocks/operatorStore";
import { submitPublicApplication } from "../../mocks/participantStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const PHONE = "010-4444-5555";

/** DEC-130: a guardian applies for each child with one phone. The last submit holds the session. */
function family(sign: { kakao: true } | { birthDate: string }, names: string[]) {
  const form = createForm(EVENT, OWNER, {});
  if ("code" in form) throw new Error(form.code);
  setLifecycle(EVENT, "ACTIVE", 1);
  setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
  const ids = Object.fromEntries(form.fields.map((field) => [field.systemKey, field.fieldId]));
  const people = names.map((name) => {
    const issued = submitPublicApplication(EVENT, form.formId, {
      answers: [
        { fieldId: ids.NAME, text: name },
        { fieldId: ids.PHONE, text: PHONE },
        { fieldId: ids.COHORT, text: "15" },
      ],
      ...sign,
    });
    if ("code" in issued) throw new Error(issued.code);
    return issued.participantId;
  });
  return { formId: form.formId, people };
}

function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("한 보호자의 여러 사람 (DEC-130)", () => {
  it("asks who to show after a Kakao return with two people, then opens that person", async () => {
    family({ kakao: true }, ["김첫째", "김둘째"]);
    openApp(`/participate/${EVENT}?choose=1`);
    expect(await screen.findByRole("heading", { name: "누구로 볼까요?" })).toBeInTheDocument();
    const second = await screen.findByRole("button", { name: "김둘째" });
    expect(second).toHaveAttribute("aria-current", "true");
    fireEvent.click(screen.getByRole("button", { name: "김첫째" }));
    expect(await screen.findByText("김첫째님, 참가 신청이 됐어요.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "누구로 볼까요?" })).not.toBeInTheDocument();
  });

  it("switches from 내 정보 and applies for one more with the same Kakao and phone", async () => {
    family({ kakao: true }, ["김첫째", "김둘째"]);
    openApp(`/participate/${EVENT}/me`);
    fireEvent.click(await screen.findByRole("link", { name: "다른 사람으로 보기" }));
    fireEvent.click(await screen.findByRole("button", { name: "김첫째" }));
    expect(await screen.findByText("김첫째님, 참가 신청이 됐어요.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "내 정보" }));
    fireEvent.click(await screen.findByRole("button", { name: "한 명 더 신청하기" }));
    // The Kakao form (no birth date), with the phone filled in.
    const phone = await screen.findByLabelText(/^전화/);
    await waitFor(() => expect(phone).toHaveValue(PHONE));
    expect(screen.queryByLabelText(/^생년월일/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^이름/), { target: { value: "김셋째" } });
    fireEvent.change(screen.getByLabelText(/^또래/), { target: { value: "17" } });
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    expect(await screen.findByRole("heading", { name: "신청했어요" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "내 신청 보기" }));
    expect(await screen.findByText("김셋째님, 참가 신청이 됐어요.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "내 정보" }));
    fireEvent.click(await screen.findByRole("link", { name: "다른 사람으로 보기" }));
    const choices = await screen.findAllByRole("button", { name: /^김/ });
    expect(choices.map((button) => button.textContent)).toEqual(["김첫째", "김둘째", "김셋째"]);
  });

  it("shows no other names to a birth-date session, only one more application", async () => {
    family({ birthDate: "20150301" }, ["이첫째", "이둘째"]);
    openApp(`/participate/${EVENT}/me`);
    const more = await screen.findByRole("button", { name: "한 명 더 신청하기" });
    expect(screen.queryByRole("link", { name: "다른 사람으로 보기" })).not.toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toContain("이첫째");
    // A chooser address with one person just closes.
    fireEvent.click(more);
    expect(await screen.findByLabelText(/^생년월일/)).toHaveValue("");
    await waitFor(() => expect(screen.getByLabelText(/^전화/)).toHaveValue(PHONE));
  });

  it("closes the chooser at once with one person", async () => {
    family({ kakao: true }, ["박하나"]);
    openApp(`/participate/${EVENT}?choose=1`);
    expect(await screen.findByText("박하나님, 참가 신청이 됐어요.")).toBeInTheDocument();
    const nav = screen.getByRole("navigation");
    expect(within(nav).getByRole("link", { name: "내 정보" })).toBeInTheDocument();
  });
});
