import { afterEach, describe, expect, it, vi } from "vitest";
import { canDeal, dealIn, dealOrder } from "./groupDeal";

const VISIBLE = { left: 10, top: 20, width: 100, height: 20, right: 110, bottom: 40, x: 10, y: 20, toJSON: () => ({}) } as DOMRect;
const BELOW = { ...VISIBLE, top: 5000, bottom: 5020 } as DOMRect;

/** A board whose rows report `rects`, and flights that never end by themselves. */
function setUp({ rects = {} as Record<string, DOMRect> } = {}) {
  const board = document.createElement("section");
  board.innerHTML = `
    <article data-group-card><li data-participant-id="old"></li><li data-participant-id="a"></li></article>
    <article data-group-card><li data-participant-id="b"></li></article>`;
  document.body.append(board);
  const cancel = vi.fn();
  const animated: string[] = [];
  const animate = function (this: HTMLElement) {
    animated.push(this.dataset.participantId!);
    return { cancel, onfinish: null } as unknown as Animation;
  };
  for (const row of board.querySelectorAll<HTMLElement>("li")) {
    row.animate = animate;
    row.getBoundingClientRect = () => rects[row.dataset.participantId!] ?? VISIBLE;
  }
  return { board, cancel, animated };
}

afterEach(() => {
  window.dispatchEvent(new KeyboardEvent("keydown"));
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("dealIn", () => {
  it("goes around the groups one person at a time", () => {
    expect(dealOrder([["a1", "a2", "a3"], ["b1"], ["c1", "c2"]])).toEqual(["a1", "b1", "c1", "a2", "c2", "a3"]);
    expect(dealOrder([])).toEqual([]);
  });

  it("moves only newly placed people who are on screen", () => {
    const { board, animated } = setUp({ rects: { b: BELOW } });
    void dealIn(board, new Set(["a", "b"]));
    expect(animated).toEqual(["a"]);
  });

  it("is off on a device that asks for less motion or cannot animate", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(canDeal()).toBe(false);
    vi.stubGlobal("matchMedia", undefined);
    expect(canDeal()).toBe(false);
  });

  it("ends by itself a moment after the last person lands", async () => {
    vi.useFakeTimers();
    const { board } = setUp();
    const ended = vi.fn();
    void dealIn(board, new Set(["a", "b"])).then(ended);
    await vi.advanceTimersByTimeAsync(1500);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(ended).toHaveBeenCalled();
  });

  it("lets a press on a button through", () => {
    const { board, cancel } = setUp();
    const button = document.body.appendChild(document.createElement("button"));
    const clicked = vi.fn();
    button.addEventListener("click", clicked);
    void dealIn(board, new Set(["a", "b"]));
    button.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    button.click();
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("ends at once on a press, and that press opens nothing; the next one works", () => {
    const { board, cancel } = setUp();
    const clicked = vi.fn();
    board.addEventListener("click", clicked);
    void dealIn(board, new Set(["a", "b"]));
    const press = () => {
      board.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      board.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    };
    press();
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(clicked).not.toHaveBeenCalled();
    press();
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(clicked).toHaveBeenCalledTimes(1);
  });
});
