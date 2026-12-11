import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { addSeparationRow, separationPairs } from "../mocks/groupSeparationStore";
import { groupPeople, moveAsOtherOperator, seedGroup } from "../mocks/groupStore";
import { setLifecycle } from "../mocks/operatorStore";
import { server } from "../mocks/server";
import { grantPermissions } from "../mocks/taskStore";
import { chooseOptionByLabel } from "../test/select";
import { autoAssignMessage } from "../api/groupAutoAssign";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

function person(label: string) {
  const [cohort, name] = label.split(" ");
  return groupPeople(EVENT).find((item) => item.name === name && item.cohort === cohort)!;
}

/** Every request path the screen sent, to show that nothing about pairs is asked without the key. */
function recordPaths(): string[] {
  const paths: string[] = [];
  server.events.on("request:start", ({ request }) => {
    paths.push(new URL(request.url).pathname);
  });
  return paths;
}

/** No word of the feature anywhere on the page ("같은 조 사람" of the roster switch is another thing). */
function expectNoTrace() {
  const hit = (document.body.textContent ?? "").match(/.{0,20}(같은 조 피하기|같은 조를 피하지|짝).{0,20}/);
  expect(hit?.[0] ?? null).toBeNull();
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

async function openSheet(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: "같은 조 피하기" }, WAIT));
  return screen.findByRole("dialog", { name: "같은 조 피하기" }, WAIT);
}

describe("같은 조 피하기 (DEC-123)", () => {
  it("lets the event OWNER add and remove a pair, with no reason field", async () => {
    await openAs(0);
    const sheet = await openSheet();
    expect(await within(sheet).findByText("아직 짝이 없어요.", {}, WAIT)).toBeInTheDocument();
    expect(within(sheet).queryByRole("textbox", { name: /사유|메모/ })).not.toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("checkbox", { name: "94 김하늘 고르기" }));
    fireEvent.click(within(sheet).getByRole("checkbox", { name: "96 박서준 고르기" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "짝 더하기" }));
    expect(await within(sheet).findByText("짝을 더했어요.", {}, WAIT)).toBeInTheDocument();
    expect(await within(sheet).findByText(/94 김하늘 · 96 박서준|96 박서준 · 94 김하늘/, {}, WAIT)).toBeInTheDocument();
    expect(within(sheet).getByText("미배정 · 미배정")).toBeInTheDocument();
    expect(separationPairs(EVENT)).toHaveLength(1);

    fireEvent.click(within(sheet).getByRole("button", { name: /짝 빼기$/ }));
    expect(await within(sheet).findByText("아직 짝이 없어요.", {}, WAIT)).toBeInTheDocument();
    expect(separationPairs(EVENT)).toHaveLength(0);
  });

  it("shows nothing to a MANAGER without the grant and asks the server nothing about pairs", async () => {
    addSeparationRow(EVENT, OWNER, { participantIds: [person("94 김하늘").participantId, person("96 박서준").participantId] });
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("95 김하람").participantId, one, true);
    const paths = recordPaths();
    await openAs(1);
    await screen.findByRole("article", { name: "1조" }, WAIT);

    expect(screen.queryByRole("button", { name: "같은 조 피하기" })).not.toBeInTheDocument();
    expectNoTrace();

    // 자동 편성 still keeps the pair apart, and the result line says nothing about it.
    fireEvent.click(await screen.findByRole("button", { name: /자동 편성$/ }, WAIT));
    expect(await screen.findByText(/명을 조에 나눴어요/, {}, WAIT)).toBeInTheDocument();
    expectNoTrace();
    expect(paths.some((path) => path.includes("group-separations"))).toBe(false);
  });

  it("opens for a MANAGER the OWNER granted it to", async () => {
    grantPermissions(EVENT, localUsers[1].userId, ["GROUP_SEPARATION_MANAGE"]);
    await openAs(1);
    const sheet = await openSheet();
    expect(await within(sheet).findByText("아직 짝이 없어요.", {}, WAIT)).toBeInTheDocument();
  });

  it("lets a manual move put a pair in one group without any warning, and the list then says 같은 조", async () => {
    addSeparationRow(EVENT, OWNER, { participantIds: [person("94 김하늘").participantId, person("96 박서준").participantId] });
    seedGroup(EVENT, "1조");
    await openAs(0);
    await screen.findByRole("article", { name: "1조" }, WAIT);

    fireEvent.click(screen.getByRole("checkbox", { name: "94 김하늘 고르기" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "96 박서준 고르기" }));
    const bar = screen.getByRole("region", { name: "고른 사람 옮기기" });
    chooseOptionByLabel(within(bar).getByLabelText("보낼 조"), "1조");
    fireEvent.click(within(bar).getByRole("button", { name: "보내기" }));
    const done = await screen.findByText("2명을 1조로 보냈어요.", {}, WAIT);
    expect(done.closest("p")?.textContent).not.toMatch(/같은 조|짝/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    const sheet = await openSheet();
    await waitFor(() => expect(within(sheet).getByText("같은 조 · 1조")).toBeInTheDocument(), WAIT);
  });

  it("tells the OWNER when 자동 편성 could not keep a pair apart", async () => {
    // One group only: the pair has nowhere else to go.
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("95 김하람").participantId, one, true);
    addSeparationRow(EVENT, OWNER, { participantIds: [person("94 김하늘").participantId, person("96 박서준").participantId] });
    await openAs(0);
    fireEvent.click(await screen.findByRole("button", { name: /자동 편성$/ }, WAIT));
    expect(await screen.findByText(/같은 조를 피하지 못한 짝이 1쌍 있어요\./, {}, WAIT)).toBeInTheDocument();
  });

  it("never puts someone into a group led by their pair, leaves them unassigned, and tells only the OWNER", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("95 김하람").participantId, one, true);
    addSeparationRow(EVENT, OWNER, { participantIds: [person("94 김하늘").participantId, person("95 김하람").participantId] });
    await openAs(0);
    fireEvent.click(await screen.findByRole("button", { name: /자동 편성$/ }, WAIT));
    expect(await screen.findByText(/조장·부조장과 짝이라 1명은 미배정으로 남겼어요\./, {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/미배정 1$/)).toBeInTheDocument(), WAIT);
  });

  it("refuses to make a pair leader and deputy of one group, in words that name no pair", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one, true);
    moveAsOtherOperator(EVENT, person("95 김하람").participantId, one);
    addSeparationRow(EVENT, OWNER, { participantIds: [person("94 김하늘").participantId, person("95 김하람").participantId] });
    await openAs(1);
    fireEvent.click(await screen.findByRole("button", { name: "조장 정하기" }, WAIT));
    const sheet = await screen.findByRole("dialog", { name: "조장 정하기" }, WAIT);
    chooseOptionByLabel(within(sheet).getByRole("combobox", { name: "1조 부조장" }), "95 김하람");
    const line = await within(sheet).findByText("이 두 사람은 한 조의 조장·부조장으로 함께 정할 수 없어요.", {}, WAIT);
    expect(line.textContent).not.toMatch(/짝|같은 조 피하기/);
  });

  it("words the result for the holder only from the counts the server sent", () => {
    expect(autoAssignMessage({ placed: 5, method: "AI", boardVersion: 1 })).toBe("5명을 조에 나눴어요. 고친 뒤 공개해 주세요.");
    expect(autoAssignMessage({ placed: 5, method: "AI", boardVersion: 1, apartTogether: 0, apartLeft: 2 })).toBe(
      "5명을 조에 나눴어요. 고친 뒤 공개해 주세요. 조장·부조장과 짝이라 2명은 미배정으로 남겼어요.",
    );
    expect(autoAssignMessage({ placed: 0, method: "RULE", boardVersion: 1 })).toBe("조에 넣은 사람이 없어요.");
  });
});
