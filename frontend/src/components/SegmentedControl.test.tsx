import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChoiceChips } from "./ChoiceChips";
import { Pagination } from "./Pagination";
import { SegmentedControl } from "./SegmentedControl";

describe("SegmentedControl", () => {
  it("marks the chosen option pressed and reports a new choice", () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="보기"
        options={[
          { value: "list", label: "목록" },
          { value: "month", label: "월" },
        ]}
        value="list"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("group", { name: "보기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "목록" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "월" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "월" }));
    expect(onChange).toHaveBeenCalledWith("month");
  });
});

describe("ChoiceChips", () => {
  it("marks the chosen chip pressed", () => {
    const onChange = vi.fn();
    render(
      <ChoiceChips
        aria-label="다른 추천"
        options={[
          { value: "COMMON", label: "공통" },
          { value: "CAMP", label: "캠프" },
        ]}
        value="CAMP"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("button", { name: "캠프" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "공통" }));
    expect(onChange).toHaveBeenCalledWith("COMMON");
  });
});

describe("Pagination", () => {
  it("marks the current page and hides a single page", () => {
    const onPage = vi.fn();
    const { rerender } = render(<Pagination page={1} totalPages={3} onPage={onPage} />);
    expect(screen.getByRole("button", { name: "2" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "1" })).not.toHaveAttribute("aria-current");
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    expect(onPage).toHaveBeenCalledWith(2);
    rerender(<Pagination page={0} totalPages={1} onPage={onPage} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
