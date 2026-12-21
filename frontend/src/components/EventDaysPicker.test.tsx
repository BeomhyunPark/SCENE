import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EventDaysPicker } from "./EventDaysPicker";

describe("날짜 더하기 달력 (#1324)", () => {
  it("달만 넘기면 날짜가 바뀌지 않고, 누른 날만 들어온다", () => {
    const onChange = vi.fn();
    render(<EventDaysPicker id="days" days={["2027-01-09", "2027-01-10"]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "+ 날짜 더하기" }));
    expect(screen.getByText("2027년 1월")).toBeTruthy();
    expect(screen.getByRole("button", { name: "1월 9일" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "다음 달" }));
    fireEvent.click(screen.getByRole("button", { name: "다음 달" }));
    fireEvent.click(screen.getByRole("button", { name: "이전 달" }));
    fireEvent.click(screen.getByRole("button", { name: "이전 달" }));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "1월 17일" }));
    expect(onChange).toHaveBeenCalledWith(["2027-01-09", "2027-01-10", "2027-01-17"]);
  });

  it("고른 날을 다시 누르면 빠지고, 하나 남은 날은 뺄 수 없다", () => {
    const onChange = vi.fn();
    const { rerender } = render(<EventDaysPicker id="days" days={["2027-01-09", "2027-01-10"]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "+ 날짜 더하기" }));
    fireEvent.click(screen.getByRole("button", { name: "1월 10일" }));
    expect(onChange).toHaveBeenCalledWith(["2027-01-09"]);

    rerender(<EventDaysPicker id="days" days={["2027-01-09"]} onChange={onChange} />);
    expect((screen.getByRole("button", { name: "1월 9일" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("바깥을 누르거나 Esc를 누르면 닫힌다", () => {
    render(<EventDaysPicker id="days" days={["2027-02-25"]} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "+ 날짜 더하기" }));
    expect(screen.getByText("2027년 2월")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("2027년 2월")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+ 날짜 더하기" }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText("2027년 2월")).toBeNull();
  });
});
