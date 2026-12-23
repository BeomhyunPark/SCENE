import { afterEach, describe, expect, it, vi } from "vitest";
import { dealIn, dealOrder } from "./groupDeal";

const VISIBLE = { left: 10, top: 20, width: 100, height: 20, right: 110, bottom: 40, x: 10, y: 20, toJSON: () => ({}) } as DOMRect;
const BELOW = { ...VISIBLE, top: 5000, bottom: 5020 } as DOMRect;

/** A board whose rows report `rects`, and flights that never end by themselves. */
function setUp({ reduced = false, rects = {} as Record<string, DOMRect> } = {}) {
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  const board = document.createElement("section");
  board.innerHTML = `
    <article data-group-card><li data-participant-id="old"></li><li data-participant-id="a"></li></article>
    <article data-group-card><li data-participant-id="b"></li></article>`;
  document.body.append(board);
  const finish = vi.fn();
  const animated: string[] = [];
  const animate = function (this: HTMLElement) {
    animated.push(this.dataset.participantId!);
    return { finish, finished: new Promise(() => {}), onfinish: null } as unknown as Animation;
  };
  board.animate = animate;
  for (const row of board.querySelectorAll<HTMLElement>("li")) {
    row.animate = animate;
    row.getBoundingClientRect = () => rects[row.dataset.participantId!] ?? VISIBLE;
  }
  return { board, finish, animated };
}

afterEach(() => {
  window.dispatchEvent(new KeyboardEvent("keydown"));
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("dealIn", () => {
  it("goes around the groups one person at a time", () => {
    expect(dealOrder([["a1", "a2", "a3"], ["b1"], ["c1", "c2"]])).toEqual(["a1", "b1", "c1", "a2", "c2", "a3"]);
    expect(dealOrder([])).toEqual([]);
  });

  it("moves only newly placed people who are on screen", () => {
    const { board, animated } = setUp({ rects: { b: BELOW } });
    dealIn(board, new Set(["a", "b"]));
    expect(animated).toEqual(["a"]);
  });

  it("does nothing on a device that asks for less motion", () => {
    const { board, animated } = setUp({ reduced: true });
    dealIn(board, new Set(["a", "b"]));
    expect(animated).toEqual([]);
  });

  it("ends at once on a press, and that press opens nothing; the next one works", () => {
    const { board, finish } = setUp();
    const clicked = vi.fn();
    board.addEventListener("click", clicked);
    dealIn(board, new Set(["a", "b"]));
    const press = () => {
      board.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      board.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    };
    press();
    expect(finish).toHaveBeenCalledTimes(2);
    expect(clicked).not.toHaveBeenCalled();
    press();
    expect(finish).toHaveBeenCalledTimes(2);
    expect(clicked).toHaveBeenCalledTimes(1);
  });
});
