import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { RETREAT, RETREAT_SETUP, seedRetreat } from "../test/summarySeed";

const RANGE = { ...RETREAT_SETUP, attendance: { partial: true, worshipOnly: true, mode: "RANGE" as const } };

function open(formId: string) {
  return render(
    <MemoryRouter initialEntries={[`/apply/${RETREAT}/${formId}?kakao=1`]}>
      <App />
    </MemoryRouter>,
  );
}

describe("public form, arrival and departure (DEC-074)", () => {
  it("picks arrival then departure on one picker, fills the slots between, and starts over on the next tap", async () => {
    const { formId } = seedRetreat(RANGE);
    open(formId);
    fireEvent.click(await screen.findByRole("radio", { name: "부분 참석" }, { timeout: 4000 }));
    const picker = screen.getByRole("group", { name: /수련회장에 언제 도착하나요.*수련회장에서 언제 출발하나요/ });
    // One picker for both questions: the days, each slot once, no "부터"/"까지" grids.
    expect(screen.queryByRole("radio", { name: "1월 22일 (금) 저녁부터" })).not.toBeInTheDocument();
    expect(within(picker).getByText("1월 22일")).toBeInTheDocument();
    const slot = (name: string) => within(picker).getByRole("button", { name });

    fireEvent.click(slot("1월 23일 (토) 저녁"));
    expect(slot("1월 23일 (토) 저녁")).toHaveAttribute("aria-pressed", "true");
    expect(within(picker).getByRole("status")).toHaveTextContent("1월 23일 저녁→…");

    // A tap before the arrival moves the arrival instead of making a reversed range.
    fireEvent.click(slot("1월 22일 (금) 집회"));
    expect(slot("1월 23일 (토) 저녁")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(slot("1월 24일 (일) 점심"));
    expect(within(picker).getByRole("status")).toHaveTextContent("1월 22일 집회→1월 24일 점심");
    expect(slot("1월 23일 (토) 저녁")).toHaveAttribute("aria-pressed", "true");
    expect(slot("1월 22일 (금) 저녁")).toHaveAttribute("aria-pressed", "false");

    // Both set: the next tap starts over from that slot. The same slot twice is one slot.
    fireEvent.click(slot("1월 23일 (토) 아침"));
    fireEvent.click(slot("1월 23일 (토) 아침"));
    expect(within(picker).getByRole("status")).toHaveTextContent("1월 23일 아침→1월 23일 아침");
    expect(slot("1월 24일 (일) 점심")).toHaveAttribute("aria-pressed", "false");
  });

  it("shows the server's refusal of a reversed range on 출발", async () => {
    const { formId } = seedRetreat({
      ...RANGE,
      gender: false,
      transport: { groupBus: false, worshipShuttle: false, car: false, publicTransit: false, support: false, partialByTime: false },
    });
    open(formId);
    fireEvent.change(await screen.findByRole("textbox", { name: /이름/ }, { timeout: 4000 }), { target: { value: "김하나" } });
    fireEvent.change(screen.getByRole("textbox", { name: /전화/ }), { target: { value: "010-1234-5678" } });
    fireEvent.change(screen.getByRole("textbox", { name: /또래/ }), { target: { value: "94" } });
    fireEvent.click(screen.getByRole("radio", { name: "부분 참석" }));
    fireEvent.click(screen.getByRole("button", { name: "1월 23일 (토) 아침" }));
    fireEvent.click(screen.getByRole("button", { name: "1월 23일 (토) 점심" }));
    // Only the server knows (e.g. the operator reordered slots after the page loaded): a 400 lands on 출발.
    const { server } = await import("../mocks/server");
    const { http } = await import("msw");
    const { problem } = await import("../mocks/problem");
    server.use(http.post("/api/v1/public/events/:eventId/forms/:formId/applications", () => problem(400, "APPLICATION_VALIDATION_FAILED")));
    fireEvent.click(screen.getByRole("checkbox", { name: /동의/ }));
    fireEvent.click(screen.getByRole("button", { name: "신청하기" }));
    const departure = screen.getByRole("group", { name: /수련회장에서 언제 출발하나요/ });
    expect(await within(departure).findByText(/출발은 도착보다 앞일 수 없어요/)).toBeInTheDocument();
    expect(screen.getByText("입력 내용을 확인해 주세요.")).toBeInTheDocument();
    // Changing either end clears it.
    fireEvent.click(screen.getByRole("button", { name: "1월 23일 (토) 저녁" }));
    expect(within(departure).queryByText(/출발은 도착보다 앞일 수 없어요/)).not.toBeInTheDocument();
  });
});
