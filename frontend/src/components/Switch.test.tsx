import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Switch } from "./Switch";
import { VisibilityToggle } from "./VisibilityToggle";

describe("Switch", () => {
  it("shows the saved state and asks for the opposite", () => {
    const onChange = vi.fn();
    render(<Switch aria-label="조원 명단 공개" checked onChange={onChange} />);
    const toggle = screen.getByRole("switch", { name: "조원 명단 공개" });
    expect(toggle).toBeChecked();
    expect(toggle).not.toHaveAttribute("aria-busy");
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("keeps its place and ignores clicks while saving", () => {
    const onChange = vi.fn();
    render(<Switch aria-label="신청 수정 받기" checked={false} pending onChange={onChange} />);
    const toggle = screen.getByRole("switch", { name: "신청 수정 받기" });
    expect(toggle).toHaveAttribute("aria-busy", "true");
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("can be off and unavailable", () => {
    const onChange = vi.fn();
    render(<Switch aria-label="신청 수정 받기" checked={false} disabled onChange={onChange} />);
    const toggle = screen.getByRole("switch", { name: "신청 수정 받기" });
    expect(toggle).toBeDisabled();
    fireEvent.click(toggle);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("names a row switch with its visible word", () => {
    render(<Switch size="s" label="사용" aria-label="또래 사용" checked onChange={() => undefined} />);
    expect(screen.getByRole("switch", { name: "또래 사용" })).toHaveTextContent("사용");
  });
});

describe("VisibilityToggle", () => {
  it("is pressed while hidden and keeps one name", () => {
    const onChange = vi.fn();
    const { rerender } = render(<VisibilityToggle aria-label="식사 숨기기" hidden={false} onChange={onChange} />);
    const toggle = screen.getByRole("button", { name: "식사 숨기기" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<VisibilityToggle aria-label="식사 숨기기" hidden onChange={onChange} />);
    expect(screen.getByRole("button", { name: "식사 숨기기" })).toHaveAttribute("aria-pressed", "true");
  });
});
