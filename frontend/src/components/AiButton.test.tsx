import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AiButton } from "./AiButton";

describe("AiButton", () => {
  it("marks the button as AI without changing the visible label", () => {
    render(<AiButton>추천 받기</AiButton>);
    const button = screen.getByRole("button", { name: "AI 추천 받기" });
    expect(button).toHaveClass("scene-button");
    expect(button.querySelector(".scene-sparkle")).toHaveAttribute("aria-hidden", "true");
    expect(button.querySelector(".scene-ai-button__sr")?.textContent).toBe("AI");
  });

  it("passes Button props through", () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <AiButton variant="primary" size={48} onClick={onClick}>
        표로 만들기
      </AiButton>,
    );
    const button = screen.getByRole("button", { name: "AI 표로 만들기" });
    expect(button).toHaveClass("scene-button--primary", "scene-button--size-48");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <AiButton loading disabled onClick={onClick}>
        표로 만들기
      </AiButton>,
    );
    expect(screen.getByRole("button", { name: "AI 표로 만들기" })).toBeDisabled();
  });

  it("holoBorder keeps the accessible name free of a doubled AI", () => {
    render(
      <AiButton holoBorder variant="secondary" aria-expanded={false}>
        AI에게 부탁하기
      </AiButton>,
    );
    const button = screen.getByRole("button", { name: "AI에게 부탁하기" });
    expect(button).toHaveClass("scene-ai-button--holo", "scene-button--secondary");
    expect(button.querySelector(".scene-ai-button__sr")).toBeNull();
    expect(button.querySelector(".scene-sparkle")).toHaveAttribute("aria-hidden", "true");
  });
});
