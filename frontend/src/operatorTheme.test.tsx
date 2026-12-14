import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { readOperatorTheme, setOperatorTheme, useApplyOperatorTheme } from "./operatorTheme";

function Applied() {
  useApplyOperatorTheme();
  return null;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});

describe("operator theme (#1192)", () => {
  it("is light until this browser chooses dark", () => {
    expect(readOperatorTheme()).toBe("light");
    setOperatorTheme("dark");
    expect(readOperatorTheme()).toBe("dark");
    setOperatorTheme("light");
    expect(localStorage.getItem("scene.operatorTheme")).toBeNull();
  });

  it("puts dark on <html> only while an operator screen is mounted, and never while printing", () => {
    const view = render(<Applied />);
    expect(document.documentElement).not.toHaveAttribute("data-theme");

    act(() => setOperatorTheme("dark"));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");

    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    expect(document.documentElement).not.toHaveAttribute("data-theme");
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");

    view.unmount();
    expect(document.documentElement).not.toHaveAttribute("data-theme");
  });
});
