import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateTimeField } from "./DateTimeField";

function Box({ start = "" }: { start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <DateTimeField name="여는" value={value} onChange={setValue} />
      <output>{value}</output>
    </>
  );
}
const value = () => screen.getByRole("status").textContent;
const time = () => screen.getByRole<HTMLInputElement>("combobox", { name: "여는 시각" });
const type = (text: string) => fireEvent.change(time(), { target: { value: text } });

afterEach(() => vi.unstubAllGlobals());

describe("DateTimeField", () => {
  it("reads a typed time when the box is left", () => {
    render(<Box start="2027-01-05T09:00" />);
    expect(time().value).toBe("오전 9:00");
    fireEvent.focus(time());
    type("1847");
    fireEvent.blur(time());
    expect(value()).toBe("2027-01-05T18:47");
    expect(time().value).toBe("오후 6:47");
  });

  it("offers both halves of the day, and the keys pick one", () => {
    render(<Box start="2027-01-05T09:00" />);
    fireEvent.focus(time());
    type("6:30");
    expect(screen.getAllByRole("option").map((row) => row.textContent)).toEqual(["오전 6:30", "오후 6:30"]);
    fireEvent.keyDown(time(), { key: "ArrowDown" });
    fireEvent.keyDown(time(), { key: "Enter" });
    expect(value()).toBe("2027-01-05T18:30");
  });

  it("picks from the half-hour list", () => {
    render(<Box start="2027-01-05T09:00" />);
    fireEvent.focus(time());
    fireEvent.click(screen.getByRole("option", { name: "오후 1:30" }));
    expect(value()).toBe("2027-01-05T13:30");
  });

  it("moves the list one row per wheel notch and leaves the value alone", () => {
    render(<Box start="2027-01-05T09:00" />);
    fireEvent.focus(time());
    const list = screen.getByRole("listbox");
    list.scrollTop = 0;
    fireEvent.wheel(list, { deltaY: 100 });
    expect(list.scrollTop).toBe(40);
    expect(value()).toBe("2027-01-05T09:00");
  });

  it("keeps text that is not a time and stops the form", () => {
    render(<Box start="2027-01-05T09:00" />);
    type("25시");
    fireEvent.blur(time());
    expect(time().value).toBe("25시");
    expect(time().validity.customError).toBe(true);
  });

  it("needs both halves, and emptying the date empties the time", () => {
    render(<Box />);
    const date = screen.getByLabelText("여는 날짜");
    fireEvent.change(date, { target: { value: "2027-01-05" } });
    expect(time()).toBeRequired();
    type("9");
    fireEvent.blur(time());
    expect(value()).toBe("2027-01-05T09:00");
    fireEvent.change(date, { target: { value: "" } });
    expect(value()).toBe("");
    expect(time()).not.toBeRequired();
  });

  it("keeps the device's own picker on a touch screen", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<Box start="2027-01-05T09:00" />);
    expect(screen.getByLabelText("여는 시각")).toHaveAttribute("type", "datetime-local");
  });
});
