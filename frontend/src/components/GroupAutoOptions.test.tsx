import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { autoOptionsOf, groupPeople, moveAsOtherOperator, seedGroup } from "../mocks/groupStore";
import { setLifecycle } from "../mocks/operatorStore";
import { chooseOption, selectValue } from "../test/select";

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };

function person(label: string) {
  const [cohort, name] = label.split(" ");
  return groupPeople(EVENT).find((item) => item.name === name && item.cohort === cohort)!;
}

async function openAs(userIndex: number) {
  setLifecycle(EVENT, "ACTIVE", 2);
  await login({ userId: localUsers[userIndex].userId });
  render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/groups`]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText(/^전체 \d+ · 배정 \d/, {}, WAIT);
}

async function openOptions(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: /자동 편성$/ }, WAIT));
  return screen.findByRole("dialog", { name: "자동 편성" }, WAIT);
}

describe("자동 편성 options (DEC-126)", () => {
  it("runs with the chosen options, leaves who fits nowhere unassigned, and shows the saved options next time", async () => {
    // 1조: 94 김하늘 (여) leads; 2조: 95 김하람 (남) leads.
    const one = seedGroup(EVENT, "1조");
    const two = seedGroup(EVENT, "2조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one, true);
    moveAsOtherOperator(EVENT, person("95 김하람").participantId, two, true);
    await openAs(0);

    const dialog = await openOptions();
    expect(within(dialog).getByRole("radio", { name: "남녀 섞기" })).toBeChecked();
    fireEvent.click(within(dialog).getByRole("radio", { name: "안 섞기" }));
    const leader = within(dialog).getByRole("combobox", { name: "조장 기준 나이" });
    expect(selectValue(leader)).toBe("OFF");
    chooseOption(leader, "YOUNGER");
    fireEvent.click(within(dialog).getByRole("button", { name: "편성하기" }));

    // 94 이수아 is not younger than her leader; 한지우 has no gender answer: both stay.
    const notice = await screen.findByText(/조건에 맞는 조가 없어 2명은 미배정으로 남겼어요\./, {}, WAIT);
    expect(notice.textContent).toMatch(/6명을 조에 나눴어요/);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "자동 편성" })).not.toBeInTheDocument(), WAIT);
    expect(autoOptionsOf(EVENT)).toEqual({ gender: "SEPARATE", leaderAge: "YOUNGER", leaderAgeYears: null, ageSpanYears: null });

    const again = await openOptions();
    expect(within(again).getByRole("radio", { name: "안 섞기" })).toBeChecked();
    expect(selectValue(within(again).getByRole("combobox", { name: "조장 기준 나이" }))).toBe("YOUNGER");
    expect(selectValue(within(again).getByRole("combobox", { name: "조원 나이 폭" }))).toBe("OFF");
    fireEvent.click(within(again).getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog", { name: "자동 편성" })).not.toBeInTheDocument();
  });

  it("sends N years for the leader and the span", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one, true);
    await openAs(0);
    const dialog = await openOptions();
    chooseOption(within(dialog).getByRole("combobox", { name: "조장 기준 나이" }), "UP_TO:2");
    chooseOption(within(dialog).getByRole("combobox", { name: "조원 나이 폭" }), "3");
    fireEvent.click(within(dialog).getByRole("button", { name: "편성하기" }));
    // 98 최예린 is 4 years from the 94 leader: outside the span.
    expect(await screen.findByText(/조건에 맞는 조가 없어 1명은 미배정으로 남겼어요\./, {}, WAIT)).toBeInTheDocument();
    expect(autoOptionsOf(EVENT)).toEqual({ gender: "MIX", leaderAge: "UP_TO", leaderAgeYears: 2, ageSpanYears: 3 });
  });
});
