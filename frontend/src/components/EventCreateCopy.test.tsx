import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { operatorRequests } from "../mocks/operatorStore";
import { makeNewEvent } from "../test/newEvent";
import { chooseOption } from "../test/select";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

async function openCreate() {
  renderAt("/login");
  fireEvent.click(await screen.findByRole("button", { name: "들어가기" }));
  fireEvent.click(await screen.findByRole("link", { name: "새 행사" }));
  expect(await screen.findByRole("heading", { name: "새 행사 만들기" })).toBeInTheDocument();
  // 어떤 행사인가요? (#1185): the copy choice is on the next step.
  fireEvent.click(await screen.findByRole("button", { name: "수련회" }));
}

/** The value (event id) of the option whose label names the seeded past event. */
function sourceValue(trigger: HTMLElement): string {
  if (trigger.getAttribute("aria-expanded") !== "true") fireEvent.click(trigger);
  const list = document.getElementById(trigger.getAttribute("aria-controls") ?? "");
  const option = Array.from(list?.querySelectorAll<HTMLElement>('[role="option"]') ?? []).find((item) =>
    /Local event/.test(item.textContent ?? ""),
  );
  return option?.dataset.value ?? "";
}

describe("새 행사 만들기 — 지난 행사에서 가져오기 (#965, DEC-115)", () => {
  it("takes the settings of a past event into a new period, with the chosen extras", async () => {
    await openCreate();
    const source = await screen.findByRole("combobox", { name: "지난 행사에서 가져오기 (선택)" });
    // Nothing extra to choose until a past event is picked.
    expect(screen.queryByRole("checkbox", { name: "조 이름" })).toBeNull();
    chooseOption(source, sourceValue(source));
    fireEvent.click(screen.getByRole("checkbox", { name: "조 이름" }));
    fireEvent.change(screen.getByRole("textbox", { name: "행사명" }), { target: { value: "2028 겨울 수련회" } });

    // The period is required: the copied dates move to it.
    fireEvent.click(screen.getByRole("button", { name: "행사 만들기" }));
    expect(await screen.findByText("기간을 넣어 주세요.")).toBeInTheDocument();
    expect(operatorRequests.some((request) => request.url.endsWith("/copies"))).toBe(false);

    fireEvent.change(document.getElementById("event-start-picker")!, { target: { value: "2028-01-21" } });
    fireEvent.change(document.getElementById("event-end-picker")!, { target: { value: "2028-01-23" } });
    expect(screen.queryByText("기간을 넣어 주세요.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "행사 만들기" }));

    expect(await screen.findByRole("heading", { level: 1, name: "홈" })).toBeInTheDocument();
    const copy = operatorRequests.find((request) => request.method === "POST" && request.url.endsWith("/copies"));
    expect(copy?.body).toMatchObject({
      name: "2028 겨울 수련회",
      startDate: "2028-01-21",
      endDate: "2028-01-23",
      groups: true,
      rooms: false,
    });
    expect(operatorRequests.some((request) => request.method === "POST" && /\/spaces\/[^/]+\/events$/.test(request.url))).toBe(false);
  });

  it("makes a plain event when nothing is picked", async () => {
    renderAt("/login");
    fireEvent.click(await screen.findByRole("button", { name: "들어가기" }));
    fireEvent.click(await screen.findByRole("link", { name: "새 행사" }));
    await makeNewEvent({ name: "새 모임" });
    expect(await screen.findByRole("heading", { level: 1, name: "홈" })).toBeInTheDocument();
    await waitFor(() =>
      expect(operatorRequests.some((request) => request.method === "POST" && /\/spaces\/[^/]+\/events$/.test(request.url))).toBe(true),
    );
    expect(operatorRequests.some((request) => request.url.endsWith("/copies"))).toBe(false);
  });
});
