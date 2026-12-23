import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { addSeparationRow } from "../mocks/groupSeparationStore";
import { autoOptionsOf, boardView, groupPeople, moveAsOtherOperator, seedGroup } from "../mocks/groupStore";
import { togetherPairs } from "../mocks/groupTogetherStore";
import { setLifecycle } from "../mocks/operatorStore";
import { GROUPS_VIEW_KEY } from "./groupsView";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

function person(label: string) {
  const [cohort, name] = label.split(" ");
  return groupPeople(EVENT).find((item) => item.name === name && item.cohort === cohort)!;
}

function groupOf(label: string) {
  return boardView(EVENT).participants.find((item) => item.participantId === person(label).participantId)!.groupId;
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

/**
 * The button is remounted as the AI one once the server says AI is available, so a button found
 * just before that swap is no longer on the page when it is clicked. Click whichever is mounted
 * until the window is open.
 */
async function openOptions(): Promise<HTMLElement> {
  await screen.findByRole("button", { name: /자동 편성$/ }, WAIT);
  return waitFor(() => {
    const open = screen.queryByRole("dialog", { name: "자동 편성" });
    if (open) return open;
    fireEvent.click(screen.getByRole("button", { name: /자동 편성$/ }));
    return screen.getByRole("dialog", { name: "자동 편성" });
  }, WAIT);
}

/** 1조: 94 김하늘 (여) leads; 2조: 95 김하람 (남) leads. */
function twoGroups() {
  const one = seedGroup(EVENT, "1조");
  const two = seedGroup(EVENT, "2조");
  moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one, true);
  moveAsOtherOperator(EVENT, person("95 김하람").participantId, two, true);
  return { one, two };
}

const pressed = (dialog: HTMLElement, group: string, name: string) =>
  within(within(dialog).getByRole("group", { name: group })).getByRole("button", { name }).getAttribute("aria-pressed");

describe("자동 편성 window (DEC-126)", () => {
  it("runs with the chosen options, leaves who fits nowhere unassigned, and opens with the saved options next time", async () => {
    twoGroups();
    await openAs(0);

    const dialog = await openOptions();
    expect(within(dialog).getByText("미배정 8명을 조 2개에 나눠요.")).toBeInTheDocument();
    expect(pressed(dialog, "성비", "섞기")).toBe("true");
    fireEvent.click(within(within(dialog).getByRole("group", { name: "성비" })).getByRole("button", { name: "안 섞기" }));
    fireEvent.click(within(within(dialog).getByRole("group", { name: "조장 기준 나이" })).getByRole("button", { name: "조장보다 어리게" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "자동 편성 시작" }));

    // 94 이수아 is not younger than her leader; 한지우 has no gender answer: both stay.
    const notice = await screen.findByText(/조건에 맞는 조가 없어 2명은 미배정으로 남겼어요\./, {}, WAIT);
    expect(notice.textContent).toMatch(/6명을 조에 나눴어요/);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "자동 편성" })).not.toBeInTheDocument(), WAIT);
    expect(autoOptionsOf(EVENT)).toEqual({ gender: "SEPARATE", leaderAge: "YOUNGER", leaderAgeYears: null, ageSpanYears: null });

    // No motion on this device (jsdom): the result shows in the cards view right away.
    expect(screen.getByRole("button", { name: "조별 카드" })).toHaveAttribute("aria-pressed", "true");
    const again = await openOptions();
    expect(pressed(again, "성비", "안 섞기")).toBe("true");
    expect(pressed(again, "조장 기준 나이", "조장보다 어리게")).toBe("true");
    expect(within(again).getByRole("switch", { name: "조원 나이 폭" })).toHaveAttribute("aria-checked", "false");
    fireEvent.click(within(again).getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog", { name: "자동 편성" })).not.toBeInTheDocument();
  });

  it("shows the result in 간단히 보기 while people fly in, then goes back to 조별 카드; a tab pressed meanwhile wins", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    const animate = vi.fn(() => ({ cancel: () => {}, onfinish: null }));
    Object.defineProperty(Element.prototype, "animate", { configurable: true, value: animate });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 10, 100, 20));
    try {
      twoGroups();
      await openAs(0);
      const tab = (name: string) => screen.getByRole("button", { name });
      const run = async () => {
        fireEvent.click(within(await openOptions()).getByRole("button", { name: "자동 편성 시작" }));
        await waitFor(() => expect(animate).toHaveBeenCalled(), WAIT);
        expect(tab("간단히 보기")).toHaveAttribute("aria-pressed", "true");
        expect(localStorage.getItem(GROUPS_VIEW_KEY)).toBeNull();
      };
      await run();
      expect(animate).toHaveBeenCalledTimes(8);
      fireEvent.keyDown(document.body, { key: "Escape" });
      await waitFor(() => expect(tab("조별 카드")).toHaveAttribute("aria-pressed", "true"));

      moveAsOtherOperator(EVENT, person("96 박서준").participantId, null);
      cleanup();
      animate.mockClear();
      await openAs(0);
      await run();
      fireEvent.pointerDown(tab("간단히 보기"));
      await waitFor(() => expect(tab("조별 카드")).toHaveAttribute("aria-pressed", "true"));
      fireEvent.click(tab("간단히 보기"));
      expect(tab("간단히 보기")).toHaveAttribute("aria-pressed", "true");
      expect(localStorage.getItem(GROUPS_VIEW_KEY)).toBe("overview");
    } finally {
      localStorage.removeItem(GROUPS_VIEW_KEY);
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      Reflect.deleteProperty(Element.prototype, "animate");
    }
  });

  it("steps N years for the leader and the span", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one, true);
    await openAs(0);
    const dialog = await openOptions();
    fireEvent.click(within(within(dialog).getByRole("group", { name: "조장 기준 나이" })).getByRole("button", { name: "N살 위까지" }));
    const leader = within(dialog).getByRole("group", { name: "조장보다 많은 나이" });
    expect(within(leader).getByText("조장과 같은 해까지")).toBeInTheDocument();
    expect(within(leader).getByRole("button", { name: "조장보다 많은 나이 줄이기" })).toBeDisabled();
    fireEvent.click(within(leader).getByRole("button", { name: "조장보다 많은 나이 늘리기" }));
    fireEvent.click(within(leader).getByRole("button", { name: "조장보다 많은 나이 늘리기" }));
    expect(within(leader).getByText("조장보다 2살 많은 것까지")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("switch", { name: "조원 나이 폭" }));
    const span = within(dialog).getByRole("group", { name: "조원 나이 폭" });
    fireEvent.click(within(span).getByRole("button", { name: "조원 나이 폭 늘리기" }));
    expect(within(span).getByText("3살 이내")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "자동 편성 시작" }));
    // 98 최예린 is 4 years from the 94 leader: outside the span.
    expect(await screen.findByText(/조건에 맞는 조가 없어 1명은 미배정으로 남겼어요\./, {}, WAIT)).toBeInTheDocument();
    expect(autoOptionsOf(EVENT)).toEqual({ gender: "MIX", leaderAge: "UP_TO", leaderAgeYears: 2, ageSpanYears: 3 });
  });

  it("lets anyone who edits the board add a 꼭 같은 조 pair that the run keeps together, even against the options", async () => {
    twoGroups();
    await openAs(1);
    const dialog = await openOptions();
    // A MANAGER without the pair key: no 같은 조 피하기 section at all.
    expect(within(dialog).queryByRole("region", { name: "같은 조 피하기" })).not.toBeInTheDocument();
    const together = within(dialog).getByRole("region", { name: "꼭 같은 조" });
    expect(await within(together).findByText("0쌍", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(within(together).getByRole("button", { name: "관리" }));
    fireEvent.click(within(together).getByRole("checkbox", { name: "96 박서준 고르기" }));
    fireEvent.click(within(together).getByRole("checkbox", { name: "97 윤가은 고르기" }));
    fireEvent.click(within(together).getByRole("button", { name: "짝 더하기" }));
    expect(await within(together).findByText("짝을 추가했어요.", {}, WAIT)).toBeInTheDocument();
    expect(await within(together).findByText("1쌍", {}, WAIT)).toBeInTheDocument();
    expect(togetherPairs(EVENT)).toHaveLength(1);

    fireEvent.click(within(within(dialog).getByRole("group", { name: "성비" })).getByRole("button", { name: "안 섞기" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "자동 편성 시작" }));
    expect(await screen.findByText(/조건 예외로 함께 넣은 짝이 1쌍 있어요\./, {}, WAIT)).toBeInTheDocument();
    expect(groupOf("96 박서준")).toBe(groupOf("97 윤가은"));
    expect(document.body.textContent).not.toMatch(/같은 조 피하기|짝이라/);
  });

  it("opens before every group has a leader, to manage pairs, but starts only once they do", async () => {
    seedGroup(EVENT, "1조");
    await openAs(0);
    const dialog = await openOptions();
    expect(within(dialog).getByText("조마다 조장을 먼저 정해 주세요.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "자동 편성 시작" })).toBeDisabled();
    expect(within(dialog).getByRole("region", { name: "꼭 같은 조" })).toBeInTheDocument();
  });

  it("shows 같은 조 피하기 in the window to the OWNER only", async () => {
    twoGroups();
    addSeparationRow(EVENT, OWNER, { participantIds: [person("96 박서준").participantId, person("98 최예린").participantId] });
    await openAs(0);
    const dialog = await openOptions();
    const apart = within(dialog).getByRole("region", { name: "같은 조 피하기" });
    expect(await within(apart).findByText("1쌍", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(within(apart).getByRole("button", { name: "관리" }));
    expect(within(apart).getByText("96 박서준 · 98 최예린")).toBeInTheDocument();
  });
});
