import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RetryButton } from "./RetryButton";

describe("RetryButton", () => {
  it("keeps its label as the name and draws the refresh icon hidden from readers", () => {
    render(<RetryButton onClick={() => undefined}>다시 시도</RetryButton>);
    const button = screen.getByRole("button", { name: "다시 시도" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveClass("scene-retry", "scene-retry--size-40", "scene-press", "scene-press--quiet");
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(button).not.toHaveAttribute("aria-busy");
  });

  it("stays busy until the returned promise settles and ignores presses meanwhile", async () => {
    let finish: () => void = () => undefined;
    const onClick = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<RetryButton onClick={onClick}>다시 시도</RetryButton>);
    const button = screen.getByRole("button", { name: "다시 시도" });

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    await act(async () => finish());
    expect(button).not.toHaveAttribute("aria-busy");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("shows an outside fetch as busy", () => {
    render(
      <RetryButton loading onClick={() => undefined}>
        새로 고침
      </RetryButton>,
    );
    expect(screen.getByRole("button", { name: "새로 고침" })).toHaveAttribute("aria-busy", "true");
  });
});
