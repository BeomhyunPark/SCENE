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

/** 참가자 정보 tile → its menu → one value. */
function addInfo(label: string) {
  fireEvent.click(screen.getByRole("button", { name: "참가자 정보" }));
  fireEvent.click(screen.getByRole("menuitem", { name: label }));
}

/** The editor zooms 1.5× in jsdom (nothing to measure): 1 mm is 1.5 × 96 / 25.4 px. */
const PX = (1.5 * 96) / 25.4;

describe("명찰 편집기", () => {
  it("offers the elements as named tiles and the participant values in a menu, without saying 변수", () => {
    render(<Host />);
    const tools = screen.getByRole("complementary", { name: "요소" });
    expect(within(tools).getAllByRole("button").map((b) => b.textContent)).toEqual(["텍스트", "참가자 정보", "배경", "이미지", "선", "사각형", "시간표"]);
    fireEvent.click(within(tools).getByRole("button", { name: "참가자 정보" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["이름", "조", "역할", "조와 역할", "또래", "행사 이름", "조직 이름"]);
    expect(document.body.textContent).not.toMatch(/변수|넣기/);
  });

  it("changes the timetable's cell, date row and line colours from its panel", () => {
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "시간표" }));
    fireEvent.input(screen.getByLabelText("칸 색"), { target: { value: "#fde2e4" } });
    fireEvent.input(screen.getByLabelText("날짜 줄 색"), { target: { value: "#1f2a5a" } });
    fireEvent.input(screen.getByLabelText("날짜 글자색"), { target: { value: "#ffffff" } });
    fireEvent.input(screen.getByLabelText("선 색"), { target: { value: "#333333" } });
    expect(latestOf().front.elements[0]).toMatchObject({ type: "timetable", fill: "#fde2e4", headFill: "#1f2a5a", headColor: "#ffffff", stroke: "#333333", color: "#000000" });
  });

  it("adds a variable text filled with the previewed person and edits it from the panel", () => {
    render(<Host />);
    addInfo("조와 역할");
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
    addInfo("이름");
    const name = texts()[0];
    expect(name).toMatchObject({ text: "{이름}", fit: true, x: 8.4, w: 88.2, letterSpacing: 0.3, lineHeight: 1.2 });
    // Tall enough that a two-letter name (about 2.1 em wide, lines 1.2 em) fills the width instead of stopping at the height.
    expect(name.h).toBeCloseTo((88.2 / 2.1) * 1.2, 1);
    const safe = canvas().querySelector(".nte-overlay__safe") as HTMLElement;
    expect(safe.style.left).toBe("3mm");
    expect(safe.style.width).toBe("99mm");
  });

  it("moves with the keyboard, undoes and redoes, duplicates and deletes", () => {
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "텍스트" }));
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
    fireEvent.click(screen.getByRole("button", { name: "텍스트" }));
    const start = texts()[0];
    const hit = within(canvas()).getByLabelText("텍스트 텍스트");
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

  it("keeps a rectangle's ratio with Shift or the lock, also for a typed width", () => {
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "사각형" }));
    const start = latestOf().front.elements[0]; // 40 × 25
    const drag = (dx: number, dy: number, shiftKey: boolean) => {
      const handle = canvas().querySelector('[data-handle="se"]') as HTMLElement;
      fireEvent.pointerDown(handle, { button: 0, clientX: 0, clientY: 0, pointerId: 3 });
      fireEvent.pointerMove(handle, { clientX: dx * PX, clientY: dy * PX, pointerId: 3, shiftKey });
      fireEvent.pointerUp(handle, { pointerId: 3 });
      return latestOf().front.elements[0];
    };
    const free = drag(10, 0, false);
    expect(free.w / free.h).not.toBeCloseTo(start.w / start.h, 2);
    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    const kept = drag(10, 0, true);
    expect(kept.w).toBeCloseTo(start.w + 10, 1);
    expect(kept.w / kept.h).toBeCloseTo(start.w / start.h, 2);

    const lock = screen.getByRole("button", { name: "비율 고정" });
    expect(lock).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(lock);
    expect(screen.getByRole("button", { name: "비율 고정" })).toHaveAttribute("aria-pressed", "true");
    expect(latestOf().front.elements[0]).toMatchObject({ lockRatio: true });
    fireEvent.change(screen.getByLabelText("폭"), { target: { value: "25" } });
    const typed = latestOf().front.elements[0];
    expect(typed.w).toBe(25);
    expect(typed.w / typed.h).toBeCloseTo(start.w / start.h, 2);
    // Locked, Shift frees it.
    const freed = drag(0, 10, true);
    expect(freed.w).toBe(25);
  });

  it("changes layer order and keeps the front and the back apart", () => {
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "사각형" }));
    fireEvent.click(screen.getByRole("button", { name: "텍스트" }));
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

  it("scales from the size before typing, so a passing small value does not squeeze the elements", () => {
    render(<Host />);
    addInfo("이름");
    fireEvent.keyDown(canvas().closest(".nte") as HTMLElement, { key: "Escape" });
    const before = texts()[0];
    const width = screen.getByLabelText("폭(mm)");
    // "1" → "12" → "120": the first two are pulled up to the 30 mm minimum on the way.
    for (const typed of ["1", "12", "120"]) fireEvent.change(width, { target: { value: typed } });
    fireEvent.blur(width);
    const after = texts()[0];
    expect(latestOf().card.widthMm).toBe(120);
    expect(after.w).toBeCloseTo((before.w * 120) / 105, 1);
    expect(after.size).toBe(before.size);
  });
});
