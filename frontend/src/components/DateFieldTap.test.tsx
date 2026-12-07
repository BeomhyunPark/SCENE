import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DateField } from "./EventCreate";

const css = readFileSync(join(process.cwd(), "src/components/EventCreate.css"), "utf8");

/** Every declaration block whose selector list mentions the date input `.event-create__picker` itself. */
function pickerRules(): string[] {
  return [...css.matchAll(/([^{}]*\.event-create__picker(?![\w-])[^{}]*)\{([^}]*)\}/g)]
    .filter(([, selector]) => !/::|:has\(|:disabled/.test(selector))
    .map(([, , body]) => body);
}

describe("날짜 칸은 실제 날짜 입력이 누르는 자리를 받는다 (#771)", () => {
  it("날짜 입력이 칸 전체를 덮고, 누르기를 막거나 1px로 줄어 있지 않다", () => {
    const rules = pickerRules();
    expect(rules.length).toBeGreaterThan(0);
    const body = rules.join("\n");
    expect(body).not.toMatch(/pointer-events:\s*none/);
    expect(body).not.toMatch(/(width|height):\s*1px/);
    expect(body).toMatch(/position:\s*absolute/);
    expect(body).toMatch(/inset:\s*0/);
    expect(body).toMatch(/width:\s*100%/);
    expect(body).toMatch(/height:\s*100%/);
    // Above the visible field and the calendar icon, which come later in the box.
    expect(body).toMatch(/z-index:\s*[1-9]/);
    // Invisible, but not hidden from hit testing.
    expect(body).toMatch(/opacity:\s*0/);
    expect(body).not.toMatch(/visibility:\s*hidden|display:\s*none/);
    // iPhone Safari zooms into inputs under 16px when they take focus.
    expect(body).toMatch(/font-size:\s*16px/);
  });

  it("날짜 입력은 보이는 칸과 달력 아이콘이 든 같은 상자 안에 있다", () => {
    render(<DateField label="시작일" id="start" value="" onChange={() => {}} />);
    const picker = document.getElementById("start-picker") as HTMLInputElement;
    expect(picker.type).toBe("date");
    const box = picker.parentElement!;
    expect(box).toHaveClass("event-create__control");
    expect(box).toContainElement(screen.getByRole("textbox", { name: "시작일" }));
    expect(box).toContainElement(screen.getByRole("button", { name: "시작일 선택" }));
    expect(picker).not.toBeDisabled();
  });

  it("고른 날짜를 2026. 10. 24로 보이고, 키보드와 화면 읽기는 이름 있는 칸에 남는다", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <DateField label="시작일" id="start" value="" min="2026-10-01" max="2026-10-31" onChange={onChange} />,
    );
    const picker = document.getElementById("start-picker") as HTMLInputElement;
    expect(picker).toHaveAttribute("min", "2026-10-01");
    expect(picker).toHaveAttribute("max", "2026-10-31");
    // The labelled field is the one a keyboard or a screen reader reaches; the overlay is not.
    expect(picker).toHaveAttribute("aria-hidden", "true");
    expect(picker).toHaveAttribute("tabindex", "-1");

    fireEvent.change(picker, { target: { value: "2026-10-24" } });
    expect(onChange).toHaveBeenCalledWith("2026-10-24");
    fireEvent.change(picker, { target: { value: "2026-11-02" } });
    expect(onChange).toHaveBeenCalledTimes(1);

    rerender(<DateField label="시작일" id="start" value="2026-10-24" min="2026-10-01" max="2026-10-31" onChange={onChange} />);
    expect(screen.getByRole("textbox", { name: "시작일" })).toHaveValue("2026. 10. 24");
  });
});
