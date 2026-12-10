import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Button } from "./Button";

const buttonCss = readFileSync(join(process.cwd(), "src/components/Button.css"), "utf8");

describe("Button", () => {
  it("uses the primary and disabled tokens from the handoff", () => {
    render(<Button>저장</Button>);
    const button = screen.getByRole("button", { name: "저장" });
    expect(button).toHaveClass("scene-button--primary");
    expect(button).toHaveClass("scene-button--size-40");
    expect(button).not.toHaveAttribute("aria-busy");

    expect(buttonCss).toMatch(
      /\.scene-button--primary\s*\{[^}]*background:\s*var\(--color-action-primary-bg\);[^}]*color:\s*var\(--color-text-on-accent\);/,
    );
    expect(buttonCss).toMatch(
      /\.scene-button--primary:disabled\s*\{[^}]*background:\s*var\(--color-action-primary-bg-disabled\);[^}]*color:\s*var\(--color-action-primary-on-disabled\);/,
    );
    expect(buttonCss).toContain("outline: 2px solid var(--color-focus-ring)");
    expect(buttonCss).toContain("outline-offset: 2px");
    expect(buttonCss).toContain("border-radius: 8px");
  });

  it("keeps the label and sets aria-busy while loading", () => {
    render(<Button loading>저장</Button>);
    const button = screen.getByRole("button", { name: "저장" });
    expect(button).toHaveAttribute("aria-busy", "true");
    const label = button.querySelector(".scene-button__label");
    expect(label).not.toBeNull();
    expect(label?.textContent).toBe("저장");
    expect(buttonCss).toMatch(/\.scene-button__label\s*\{[^}]*white-space:\s*nowrap;/);
    expect(button.querySelector(".scene-button__spinner")).not.toBeNull();
  });

  it("fills the row on a phone only when block, keeping the control height", () => {
    const { rerender } = render(<Button>신청하기</Button>);
    expect(screen.getByRole("button", { name: "신청하기" })).not.toHaveClass("scene-button--block");
    rerender(<Button block>신청하기</Button>);
    const button = screen.getByRole("button", { name: "신청하기" });
    expect(button).toHaveClass("scene-button--block");
    expect(button).toHaveClass("scene-button--size-40");
    // 휴대폰에서 폭만 채우고 높이는 컨트롤 높이 그대로 (#913).
    expect(buttonCss).toMatch(/@media \(max-width: 480px\)\s*\{\s*\.scene-button--block\s*\{\s*width:\s*100%;\s*\}/);
  });

  it("draws only two control heights from the size tokens, with a minimum width (#913)", () => {
    expect(buttonCss).toMatch(/\.scene-button\s*\{[^}]*font:\s*var\(--scene-body-m-strong\);/);
    // size 48·40 → 기본(32), size 32 → 작게(28). 숫자는 tokens.css 한 곳에만 있다.
    expect(buttonCss).toMatch(
      /\.scene-button--size-48,\s*\.scene-button--size-40\s*\{[^}]*min-width:\s*56px;[^}]*height:\s*var\(--scene-control-height\);/,
    );
    expect(buttonCss).toMatch(/\.scene-button--size-32\s*\{[^}]*min-width:\s*48px;[^}]*height:\s*var\(--scene-control-height-s\);/);
    expect(buttonCss).not.toMatch(/min-height:\s*(32|40|48)px/);
  });

  it("gives secondary the light teal outline, shadow and accent icon (#913 A-2)", () => {
    expect(buttonCss).toMatch(
      /\.scene-button--secondary\s*\{[^}]*border-color:\s*var\(--color-border-button\);[^}]*box-shadow:\s*0 1px 2px var\(--color-shadow-button\);/,
    );
    expect(buttonCss).toMatch(/\.scene-button--secondary \.scene-icon\s*\{[^}]*color:\s*var\(--color-accent\);/);
    expect(buttonCss).toMatch(
      /\.scene-button--secondary:hover:not\(:disabled\)\s*\{[^}]*border-color:\s*var\(--color-border-selected\);[^}]*background:\s*var\(--color-bg-button-hover\);/,
    );
    expect(buttonCss).not.toContain("--color-border-control");
  });

  it("uses disabled tokens when disabled", () => {
    render(<Button disabled>저장</Button>);
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
  });
});
