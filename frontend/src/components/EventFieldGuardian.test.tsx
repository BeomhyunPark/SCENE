import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { seedCheckIn } from "../mocks/checkInStore";
import { localUsers } from "../mocks/fixtures/seed";
import { addField } from "../mocks/formStore";
import { DAY_REACHED, setEventType, setLifecycle, setStartDate } from "../mocks/operatorStore";
import { submitPublicApplication } from "../mocks/participantStore";
import { RETREAT, seedRetreat } from "../test/summarySeed";

const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

/** A 성경학교 whose form asks 보호자 이름 (user 2026-12-21): the 귀가 dialog names the guardian, not the phone. */
function seedChild(): void {
  const retreat = seedRetreat();
  const form = addField(RETREAT, retreat.formId, OWNER, { label: "보호자 이름", answerType: "SHORT_TEXT" });
  if ("code" in form) throw new Error(form.code);
  const guardianId = form.fields.find((field) => field.label === "보호자 이름")!.fieldId;
  const submitted = submitPublicApplication(RETREAT, retreat.formId, {
    answers: [
      { fieldId: retreat.fieldId("NAME"), text: "하나" },
      { fieldId: retreat.fieldId("PHONE"), text: "010-1111-0001" },
      { fieldId: retreat.fieldId("COHORT"), text: "94" },
      { fieldId: retreat.fieldId("GENDER"), value: { optionId: "opt_female" } },
      { fieldId: retreat.fieldId("ATTENDANCE"), value: { optionId: "opt_full" } },
      { fieldId: guardianId, text: " 김영희 " },
    ],
    birthDate: "20190315",
  });
  if ("code" in submitted) throw new Error(submitted.code);
  setEventType(RETREAT, "BIBLE_SCHOOL");
  setLifecycle(RETREAT, "ACTIVE", 2);
  setStartDate(RETREAT, DAY_REACHED);
  seedCheckIn(RETREAT, submitted.participantId);
}

describe("귀가 shows the guardian the form named", () => {
  it("puts 보호자 이름 above 데려간 사람 in the row's 귀가 dialog", async () => {
    seedChild();
    await login({ userId: OWNER });
    render(
      <MemoryRouter initialEntries={[`/events/${RETREAT}/field`]}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "귀가" }, WAIT));
    const button = await screen.findByRole("button", { name: /하나 귀가$/ }, WAIT);
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: /하나 님 귀가/ });
    await waitFor(() => expect(within(dialog).getByText("보호자 김영희")).toBeInTheDocument(), WAIT);
    expect(within(dialog).queryByText(/010/)).toBeNull();
  });
});
