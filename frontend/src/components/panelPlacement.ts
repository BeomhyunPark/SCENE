/** Where a list panel opens under (or over) its box; shared by Select and ZonePicker (#1415). */
export type Placement = {
  left: number;
  /** 트리거 폭. 목록은 이 폭으로 열리고, 글이 길면 maxWidth까지만 넓어진다. */
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
};

const GAP = 6;
const EDGE = 8;
const PANEL_MAX = 272;

/**
 * The box a `position: fixed` panel is laid out in. Normally the viewport, but an ancestor with a
 * transform, filter or backdrop-filter (the dark theme's glass dialog) becomes it, and the panel
 * would then open that far off the trigger (#1273, iPhone 웹앱).
 */
function fixedOrigin(trigger: HTMLElement): { left: number; top: number; height: number } | null {
  for (let node = trigger.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    const backdrop = style.backdropFilter || (style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter || "none";
    if (style.transform !== "none" || style.filter !== "none" || backdrop !== "none" || style.perspective !== "none") {
      const rect = node.getBoundingClientRect();
      return { left: rect.left, top: rect.top, height: rect.height };
    }
  }
  return null;
}

export function placePanel(trigger: HTMLElement): Placement {
  const rect = trigger.getBoundingClientRect();
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const minWidth = Math.min(rect.width, viewportWidth - EDGE * 2);
  const left = Math.min(Math.max(rect.left, EDGE), viewportWidth - EDGE - minWidth);
  const maxWidth = viewportWidth - EDGE - left;
  const below = viewportHeight - rect.bottom - GAP - EDGE;
  const above = rect.top - GAP - EDGE;
  const origin = fixedOrigin(trigger);
  const dx = origin?.left ?? 0;
  const dy = origin?.top ?? 0;
  if (below < Math.min(PANEL_MAX, 180) && above > below) {
    const bottom = viewportHeight - rect.top + GAP;
    return {
      left: left - dx,
      minWidth,
      maxWidth,
      // `bottom` counts from the containing box's bottom edge, not the viewport's.
      bottom: origin ? bottom - (viewportHeight - (origin.top + origin.height)) : bottom,
      maxHeight: Math.min(PANEL_MAX, above),
    };
  }
  return { left: left - dx, minWidth, maxWidth, top: rect.bottom + GAP - dy, maxHeight: Math.min(PANEL_MAX, Math.max(below, 120)) };
}
