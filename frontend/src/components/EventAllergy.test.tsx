import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localUsers } from "../mocks/fixtures/seed";
import { addField } from "../mocks/formStore";
import { setMealCountsNow } from "../mocks/mealCounts";
import { submitPublicApplication } from "../mocks/participantStore";
import { RETREAT, seedRetreat } from "../test/summarySeed";

const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

/** Three applicants; the form has an 알레르기·복용약 question only when `ask` is true. */
function seedAllergies(ask: boolean) {
  const retreat = seedRetreat();
  let allergyId: string | null = null;
  if (ask) {
    const form = addField(RETREAT, retreat.formId, OWNER, { label: "알레르기·복용약", answerType: "LONG_TEXT" });
    if ("code" in form) throw new Error(form.code);
    allergyId = form.fields.find((field) => field.label === "알레르기·복용약")!.fieldId;
  }
  let seeded = 0;
  const apply = (name: string, allergy: string | null) => {
    seeded += 1;
    const items = [
      { fieldId: retreat.fieldId("NAME"), text: name },
      { fieldId: retreat.fieldId("PHONE"), text: `010-1111-${String(seeded).padStart(4, "0")}` },
      { fieldId: retreat.fieldId("COHORT"), text: "94" },
      { fieldId: retreat.fieldId("GENDER"), value: { optionId: "opt_female" } },
      { fieldId: retreat.fieldId("ATTENDANCE"), value: { optionId: "opt_full" } },
      ...(allergyId && allergy !== null ? [{ fieldId: allergyId, text: allergy }] : []),
    ];
    const submitted = submitPublicApplication(RETREAT, retreat.formId, { answers: items, birthDate: "20050315" });
    if ("code" in submitted) throw new Error(submitted.code);
  };
  apply("하나", "땅콩");
  apply("두리", "없음");
  apply("세찬", "우유\n계란");
  apply("네오", "새우 알레르기");
}

afterEach(() => {
  setMealCountsNow(null);
});

describe("알레르기 답이 식수 현황과 현장 운영에 보여요", () => {
  it("식수 현황 says how many wrote one, and 없음 does not count", async () => {
    seedAllergies(true);
    setMealCountsNow(new Date("2027-01-22T10:00:00+09:00"));
    await login({ userId: OWNER });
    render(
      <MemoryRouter initialEntries={[`/events/${RETREAT}/meals`]}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText("알레르기 3명", {}, WAIT)).toBeInTheDocument();
  });

  it("현장 운영 puts the answer under the name of the person who wrote one", async () => {
    seedAllergies(true);
    setMealCountsNow(new Date("2027-01-22T10:00:00+09:00"));
    await login({ userId: OWNER });
    render(
      <MemoryRouter initialEntries={[`/events/${RETREAT}/field`]}>
        <App />
      </MemoryRouter>,
    );

    const list = await screen.findByRole("list", { name: "체크인 명단" }, WAIT);
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(4), WAIT);
    const lineOf = (name: string) => screen.getByRole("listitem", { name: new RegExp(name) }).querySelector(".event-field__allergy");
    expect(lineOf("하나")).toHaveTextContent("알레르기 땅콩");
    expect(lineOf("세찬")).toHaveTextContent("알레르기 우유 계란");
    // An answer that already says 알레르기 is not prefixed twice.
    expect(lineOf("네오")).toHaveTextContent(/^새우 알레르기$/);
    expect(lineOf("두리")).toBeNull();
  });

  it("shows nothing on either screen when the form has no such question", async () => {
    seedAllergies(false);
    setMealCountsNow(new Date("2027-01-22T10:00:00+09:00"));
    await login({ userId: OWNER });
    const field = render(
      <MemoryRouter initialEntries={[`/events/${RETREAT}/field`]}>
        <App />
      </MemoryRouter>,
    );
    const list = await screen.findByRole("list", { name: "체크인 명단" }, WAIT);
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(4), WAIT);
    expect(screen.queryByText(/알레르기/)).toBeNull();
    field.unmount();

    render(
      <MemoryRouter initialEntries={[`/events/${RETREAT}/meals`]}>
        <App />
      </MemoryRouter>,
    );
    await screen.findByRole("region", { name: "식사별 식수" }, WAIT);
    expect(screen.queryByText(/알레르기/)).toBeNull();
  });
});
