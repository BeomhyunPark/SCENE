import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AiButton } from "./AiButton";

describe("AiButton", () => {
  it("shows the sparkle and a holographic border, and the name is the visible text", () => {
    render(<AiButton variant="secondary">AI로 추천 받기</AiButton>);
    const button = screen.getByRole("button", { name: "AI로 추천 받기" });
    expect(button).toHaveClass("scene-button", "scene-ai-button");
    expect(button.querySelector(".scene-sparkle")).toHaveAttribute("aria-hidden", "true");
    expect(button.querySelector(".scene-ai-button__sr")).toBeNull();
  });

  it("passes Button props through", () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <AiButton variant="primary" size={48} onClick={onClick}>
        AI로 표 만들기
      </AiButton>,
    );
    const button = screen.getByRole("button", { name: "AI로 표 만들기" });
    expect(button).toHaveClass("scene-ai-button", "scene-button--primary", "scene-button--size-48");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <AiButton loading disabled onClick={onClick}>
        AI로 표 만들기
      </AiButton>,
    );
    expect(screen.getByRole("button", { name: "AI로 표 만들기" })).toBeDisabled();
  });
});
