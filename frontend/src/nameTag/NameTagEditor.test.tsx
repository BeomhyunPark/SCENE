import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { chooseOption } from "../test/select";
import { NameTagEditor } from "./NameTagEditor";
import { emptyTemplate, valuesOf, type SideKey, type Template, type TextElement } from "./template";
import { useTemplateHistory } from "./useTemplateHistory";
import { useEffect, useState } from "react";

const values = valuesOf({ name: "김하늘", cohort: "94", group: { groupId: "g", name: "11조" }, role: "LEADER" }, "겨울수련회", "드림");
const timetable = { days: [], items: [] };
const seen: Template[] = [];

function Host({ initial = emptyTemplate() }: { initial?: Template }) {
  const history = useTemplateHistory(initial);
  const [side, setSide] = useState<SideKey>("front");
  useEffect(() => {
    seen.push(history.template);
  }, [history.template]);
  return <NameTagEditor history={history} side={side} onSide={setSide} values={values} timetable={timetable} />;
}

/** The template as it stands after the last render. */
const latestOf = () => seen[seen.length - 1];

function canvas() {
  return screen.getByTestId("name-tag-canvas");
}

function texts(): TextElement[] {
  return latestOf().front.elements.filter((e): e is TextElement => e.type === "text");
}

/** The editor zooms 1.5× in jsdom (nothing to measure): 1 mm is 1.5 × 96 / 25.4 px. */
const PX = (1.5 * 96) / 25.4;

describe("명찰 편집기", () => {
  it("adds a variable text filled with the previewed person and edits it from the panel", () => {
    render(<Host />);
    chooseOption(screen.getByRole("combobox", { name: "변수 글자" }), "조 역할");
    expect(canvas()).toHaveTextContent("11조 조장");
    const area = screen.getByLabelText("내용");
    fireEvent.change(area, { target: { value: "{이름} 님" } });
    expect(canvas()).toHaveTextContent("김하늘 님");
    fireEvent.click(screen.getByRole("checkbox", { name: "폭에 맞추기" }));
    expect(texts()[0].fit).toBe(true);
    expect(screen.getByLabelText("크기(pt)")).toBeDisabled();
  });

  it("gives a new name box side margins of about 8% and shows a 3 mm safe area only in the editor", () => {
    render(<Host />);
    chooseOption(screen.getByRole("combobox", { name: "변수 글자" }), "이름");
    const name = texts()[0];
    expect(name).toMatchObject({ text: "{이름}", fit: true, x: 8.4, w: 88.2 });
    const safe = canvas().querySelector(".nte-overlay__safe") as HTMLElement;
    expect(safe.style.left).toBe("3mm");
    expect(safe.style.width).toBe("99mm");
  });

  it("moves with the keyboard, undoes and redoes, duplicates and deletes", () => {
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "글자" }));
    const start = texts()[0];
    const editor = canvas().closest(".nte") as HTMLElement;
    fireEvent.keyDown(editor, { key: "ArrowRight" });
    fireEvent.keyDown(editor, { key: "ArrowDown", shiftKey: true });
    expect(texts()[0]).toMatchObject({ x: start.x + 1, y: start.y + 5 });
    fireEvent.keyDown(editor, { key: "z", ctrlKey: true });
    expect(texts()[0]).toMatchObject({ x: start.x, y: start.y });
    fireEvent.keyDown(editor, { key: "z", ctrlKey: true, shiftKey: true });
    expect(texts()[0]).toMatchObject({ x: start.x + 1, y: start.y + 5 });
    fireEvent.keyDown(editor, { key: "d", ctrlKey: true });
    expect(texts()).toHaveLength(2);
    expect(texts()[1].x).toBe(texts()[0].x + 3);
    fireEvent.keyDown(editor, { key: "Delete" });
    expect(texts()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    expect(texts()).toHaveLength(2);
  });

  it("drags an element, snaps its centre to the card centre, and makes it one undo step", () => {
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "글자" }));
    const start = texts()[0];
    const hit = within(canvas()).getByLabelText("글자 글자");
    fireEvent.pointerDown(hit, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(hit, { clientX: 100 + 20 * PX, clientY: 100 + 10 * PX, pointerId: 1 });
    fireEvent.pointerMove(hit, { clientX: 100 + 30 * PX + 0.5, clientY: 100 + 10 * PX, pointerId: 1 });
    fireEvent.pointerUp(hit, { pointerId: 1 });
    const moved = texts()[0];
    expect(moved.y).toBeCloseTo(start.y + 10, 1);
    expect(moved.x + moved.w).toBeLessThanOrEqual(105);
    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    expect(texts()[0]).toMatchObject({ x: start.x, y: start.y });
    // A short move back near the middle snaps the centre to the card's centre line.
    fireEvent.pointerDown(hit, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(hit, { clientX: 100 + 1 * PX, clientY: 100 + 4 * PX, pointerId: 1 });
    fireEvent.pointerUp(hit, { pointerId: 1 });
    expect(texts()[0].x + texts()[0].w / 2).toBeCloseTo(52.5, 5);
  });

  it("resizes from a corner and keeps the box inside the card", () => {
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "사각형" }));
    const start = latestOf().front.elements[0];
    const handle = canvas().querySelector('[data-handle="se"]') as HTMLElement;
    fireEvent.pointerDown(handle, { button: 0, clientX: 0, clientY: 0, pointerId: 2 });
    fireEvent.pointerMove(handle, { clientX: 500 * PX, clientY: 7 * PX, pointerId: 2, altKey: true });
    fireEvent.pointerUp(handle, { pointerId: 2 });
    const out = latestOf().front.elements[0];
    expect(out.x + out.w).toBeCloseTo(105);
    expect(out.h).toBeCloseTo(start.h + 7);
  });

  it("changes layer order and keeps the front and the back apart", () => {
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "사각형" }));
    fireEvent.click(screen.getByRole("button", { name: "글자" }));
    expect(latestOf().front.elements.map((e) => e.type)).toEqual(["rect", "text"]);
    fireEvent.click(screen.getByRole("button", { name: "맨 뒤" }));
    expect(latestOf().front.elements.map((e) => e.type)).toEqual(["text", "rect"]);
    fireEvent.click(screen.getByRole("button", { name: "뒷면" }));
    fireEvent.click(screen.getByRole("button", { name: "시간표" }));
    expect(latestOf().back.elements.map((e) => e.type)).toEqual(["timetable"]);
    expect(canvas()).toHaveTextContent("공개된 일정표가 없어요");
    expect(latestOf().front.elements).toHaveLength(2);
  });

  it("changes the card size and pulls elements in", () => {
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "시간표" }));
    fireEvent.keyDown(canvas().closest(".nte") as HTMLElement, { key: "Escape" });
    chooseOption(screen.getByRole("combobox", { name: "카드 크기" }), "card");
    expect(latestOf().card).toEqual({ widthMm: 90, heightMm: 55 });
    const tt = latestOf().front.elements[0];
    expect(tt.x + tt.w).toBeLessThanOrEqual(90);
    expect(tt.y + tt.h).toBeLessThanOrEqual(55);
  });
});
