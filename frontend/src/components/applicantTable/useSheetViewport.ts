import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import type { Density } from "./model";

/** How far past the visible part rows are still drawn, in px. */
export const OVERSCAN = 480;

/**
 * The part of the sheet in view, for drawing only those rows (`port`, its scroll top rounded to
 * half the overscan), and the measured height of the column header (`headH`).
 */
export function useSheetViewport(sheet: RefObject<HTMLDivElement | null>, head: RefObject<HTMLTableSectionElement | null>, density: Density, columnCount: number) {
  // Until the sheet is measured it counts as tall as the window, not as every row: a long list is not drawn whole first.
  const [port, setPort] = useState(() => ({ top: 0, height: window.innerHeight }));
  const [headH, setHeadH] = useState(36);

  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const step = OVERSCAN / 2;
    const read = () => {
      const top = Math.floor(el.scrollTop / step) * step;
      const height = el.clientHeight;
      setPort((before) => (before.top === top && before.height === height ? before : { top, height }));
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    observer?.observe(el);
    return () => {
      el.removeEventListener("scroll", read);
      observer?.disconnect();
    };
    // Once, on mount: the refs are the sheet's own and do not change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const height = head.current?.getBoundingClientRect().height;
    // The header is measured once drawn; it settles after one more render at most.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (height && Math.round(height) !== headH) setHeadH(Math.round(height));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headH, density, columnCount]);

  return { port, headH };
}
