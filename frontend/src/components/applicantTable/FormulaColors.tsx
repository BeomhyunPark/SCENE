import { useLayoutEffect, useRef, type ReactNode } from "react";
import { REF_COLORS, type RefMark } from "./formula";

/**
 * The formula being typed with each reference in its colour (#946), laid over the editor whose own
 * text is see-through, and scrolled with it.
 */
export function FormulaColors({ text, marks, colors, className }: { text: string; marks: RefMark[]; colors: number[]; className: string }) {
  const mirror = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = mirror.current;
    const input = el?.previousElementSibling;
    if (!el || !(input instanceof HTMLElement)) return;
    const sync = () => {
      el.scrollLeft = input.scrollLeft;
      el.scrollTop = input.scrollTop;
    };
    sync();
    const events = ["scroll", "input", "keyup", "keydown", "select", "mouseup", "focus"];
    events.forEach((name) => input.addEventListener(name, sync));
    return () => events.forEach((name) => input.removeEventListener(name, sync));
  }, []);
  useLayoutEffect(() => {
    const el = mirror.current;
    const input = el?.previousElementSibling;
    if (el && input instanceof HTMLElement) el.scrollLeft = input.scrollLeft;
  });
  const parts: ReactNode[] = [];
  let at = 0;
  marks.forEach((mark, i) => {
    if (mark.start > at) parts.push(text.slice(at, mark.start));
    parts.push(
      <span key={i} style={{ color: REF_COLORS[colors[i]] }}>
        {text.slice(mark.start, mark.end)}
      </span>,
    );
    at = mark.end;
  });
  if (at < text.length) parts.push(text.slice(at));
  return (
    <span ref={mirror} className={className} aria-hidden="true">
      {parts}
      {"\u200b"}
    </span>
  );
}
