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

  it("fills the row with the size-48 look on a phone only when block", () => {
    const { rerender } = render(<Button>신청하기</Button>);
    expect(screen.getByRole("button", { name: "신청하기" })).not.toHaveClass("scene-button--block");
    rerender(<Button block>신청하기</Button>);
    const button = screen.getByRole("button", { name: "신청하기" });
    expect(button).toHaveClass("scene-button--block");
    expect(button).toHaveClass("scene-button--size-40");
    expect(buttonCss).toMatch(
      /@media \(max-width: 480px\)\s*\{\s*\.scene-button--block\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*48px;[^}]*font:\s*var\(--scene-body-l-strong\);/,
    );
  });

  it("draws each size at exactly its height with a minimum width (#913)", () => {
    // min-height only and no vertical padding, so 40 stays 40 next to IconButton and Select (was 43).
    expect(buttonCss).toMatch(/\.scene-button\s*\{[^}]*font-weight:\s*600;[^}]*line-height:\s*20px;/);
    for (const [size, width, pad] of [
      [48, 88, 20],
      [40, 72, 16],
      [32, 56, 12],
    ]) {
      expect(buttonCss).toMatch(
        new RegExp(`\\.scene-button--size-${size}\\s*\\{[^}]*min-width:\\s*${width}px;[^}]*min-height:\\s*${size}px;[^}]*padding:\\s*0 ${pad}px;`),
      );
    }
  });

  it("gives secondary the light teal outline, shadow and accent icon (#913 A-2)", () => {
    expect(buttonCss).toMatch(
      /\.scene-button--secondary\s*\{[^}]*border-color:\s*var\(--color-border-button\);[^}]*box-shadow:\s*0 1px 2px var\(--color-shadow-button\);/,
    );
    expect(buttonCss).toMatch(/\.scene-button--secondary \.scene-icon\s*\{[^}]*color:\s*var\(--color-accent\);/);
    expect(buttonCss).toMatch(
      /\.scene-button--secondary:hover:not\(:disabled\)\s*\{[^}]*border-color:\s*var\(--color-accent\);[^}]*background:\s*var\(--color-bg-button-hover\);/,
    );
    expect(buttonCss).not.toContain("--color-border-control");
  });

  it("uses disabled tokens when disabled", () => {
    render(<Button disabled>저장</Button>);
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
  });
});
