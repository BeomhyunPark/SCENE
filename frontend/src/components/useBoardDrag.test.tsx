import { Profiler } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useBoardDrag, useStableHandler } from "./useBoardDrag";

/** A board with two drop rows. `withGhost` attaches `ghostRef` (조 편성·숙소); without it the ghost reads drag.x (차량). */
function Board({ withGhost }: { withGhost: boolean }) {
  const { drag, start, ghostRef } = useBoardDrag({ onDropPeople: () => {}, onDropGroup: () => {}, onPage: () => {} });
  return (
    <div>
      <div data-testid="from" onPointerDown={(event) => start(event, { kind: "people", ids: ["p1"], label: "94 김하늘" }, true)} />
      <p data-testid="over">{drag ? JSON.stringify(drag.over) : ""}</p>
      {drag ? (
        withGhost ? (
          <div data-testid="ghost" ref={ghostRef} />
        ) : (
          <div data-testid="ghost" style={{ left: drag.x, top: drag.y }} />
        )
      ) : null}
    </div>
  );
}

function zone(groupId: string): HTMLElement {
  const element = document.createElement("div");
  element.dataset.drop = "group";
  element.dataset.groupId = groupId;
  document.body.appendChild(element);
  return element;
}

/** Counts the board's renders with the Profiler (one per commit that rendered it). */
function counted(withGhost: boolean) {
  const renders = { count: 0 };
  render(
    <Profiler id="board" onRender={() => void (renders.count += 1)}>
      <Board withGhost={withGhost} />
    </Profiler>,
  );
  return renders;
}

describe("useBoardDrag (#1169)", () => {
  const original = document.elementFromPoint;
  afterEach(() => {
    document.elementFromPoint = original;
    document.querySelectorAll("[data-drop]").forEach((element) => element.remove());
    cleanup();
  });

  it("with ghostRef, moves the ghost in the DOM and renders the board only when the drop target changes", () => {
    const one = zone("g1");
    const two = zone("g2");
    let under: Element | null = one;
    document.elementFromPoint = () => under;
    const renders = counted(true);
    fireEvent.pointerDown(screen.getByTestId("from"), { pointerId: 1, button: 0, pointerType: "touch", clientX: 0, clientY: 0 });
    act(() => void fireEvent.pointerMove(window, { pointerId: 1, clientX: 20, clientY: 20 }));
    const ghost = screen.getByTestId("ghost");
    expect(ghost.style.left).toBe("20px");
    expect(ghost.style.top).toBe("20px");
    expect(screen.getByTestId("over")).toHaveTextContent('"groupId":"g1"');
    const afterStart = renders.count;

    // Over the same card: the ghost follows, the board does not render.
    for (let x = 30; x <= 90; x += 10) act(() => void fireEvent.pointerMove(window, { pointerId: 1, clientX: x, clientY: x / 2 }));
    expect(renders.count).toBe(afterStart);
    expect(ghost.style.left).toBe("90px");
    expect(ghost.style.top).toBe("45px");

    // Onto another card: one render with the new target.
    under = two;
    act(() => void fireEvent.pointerMove(window, { pointerId: 1, clientX: 100, clientY: 60 }));
    expect(renders.count).toBe(afterStart + 1);
    expect(screen.getByTestId("over")).toHaveTextContent('"groupId":"g2"');
    expect(screen.getByTestId("ghost").style.left).toBe("100px");

    act(() => void fireEvent.pointerUp(window, { pointerId: 1, clientX: 100, clientY: 60 }));
    expect(screen.queryByTestId("ghost")).toBeNull();
  });

  it("without ghostRef, still sets drag on every pointer move (the ghost reads drag.x and drag.y)", () => {
    document.elementFromPoint = () => zone("g1");
    const renders = counted(false);
    fireEvent.pointerDown(screen.getByTestId("from"), { pointerId: 2, button: 0, pointerType: "touch", clientX: 0, clientY: 0 });
    act(() => void fireEvent.pointerMove(window, { pointerId: 2, clientX: 20, clientY: 20 }));
    const afterStart = renders.count;
    act(() => void fireEvent.pointerMove(window, { pointerId: 2, clientX: 40, clientY: 30 }));
    expect(renders.count).toBeGreaterThan(afterStart);
    expect(screen.getByTestId("ghost").style.left).toBe("40px");
    expect(screen.getByTestId("ghost").style.top).toBe("30px");
    act(() => void fireEvent.keyDown(window, { key: "Escape" }));
    expect(screen.queryByTestId("ghost")).toBeNull();
  });
});

describe("useStableHandler", () => {
  it("keeps one function across renders and calls the latest handler", () => {
    const seen: ((value: string) => string)[] = [];
    function Probe({ prefix }: { prefix: string }) {
      const handler = useStableHandler((value: string) => `${prefix}${value}`);
      seen.push(handler);
      return null;
    }
    const { rerender } = render(<Probe prefix="a" />);
    rerender(<Probe prefix="b" />);
    expect(seen[0]).toBe(seen[1]);
    expect(seen[1]("x")).toBe("bx");
  });
});
