import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LoadMoreButton } from "./LoadMoreButton";

describe("LoadMoreButton", () => {
  it("loads the next page when pressed", () => {
    const onClick = vi.fn();
    render(<LoadMoreButton loading={false} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "더 보기" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("stays in place while loading and ignores repeat presses", () => {
    const onClick = vi.fn();
    render(<LoadMoreButton loading onClick={onClick} />);
    const button = screen.getByRole("button", { name: "더 보기" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});
