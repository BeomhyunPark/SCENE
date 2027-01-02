import type { HallScreen } from "../api/hallScreen";
import type { DesignValues, Element, FontKey, ImageElement, Side, Template, TextElement } from "../nameTag/template";
import dawn from "./dawn.webp?inline";

/**
 * The design of 집회장 큰 화면 (DEC-186): the name tag's template (#990) on one 16:9 side, with the variables of a
 * 집회. The server checks the same (`HallScreenDesign`).
 */
export const HALL_KIND = "hall-screen";
export const HALL_CARD = { widthMm: 160, heightMm: 90 } as const;
export const HALL_VARIABLES = ["집회 이름", "남은 시간", "시작 시각", "행사 이름", "조직 이름"] as const;

const LEFT = "{남은 시간}";
const START = "{시작 시각}";
const TITLE = "{집회 이름}";

/** What a first design is made of: a picture without words that fills a wide screen, and what reads on it. */
export type HallLook = { art: string; paper: string; ink: string; font: FontKey };

const DAWN: HallLook = { art: dawn, paper: "#070d1f", ink: "#ffffff", font: "gothic" };

export function hallTemplate({ art, paper, ink, font }: HallLook = DAWN): Template {
  const { widthMm, heightMm } = HALL_CARD;
  const text = (id: string, y: number, h: number, size: number, weight: 400 | 700 | 900, content: string, extra: Partial<TextElement> = {}): TextElement => ({
    id, type: "text", x: 10, y, w: widthMm - 20, h, text: content, font, size, weight, color: ink, letterSpacing: 0, lineHeight: 1.2, align: "center", fit: false, ...extra,
  });
  return {
    schema: 1,
    card: { widthMm, heightMm },
    front: {
      background: paper,
      elements: [
        { id: "background", type: "image", x: 0, y: 0, w: widthMm, h: heightMm, src: art, role: "background", fit: "cover", opacity: 1 },
        text("title", 12, 12, 23, 700, TITLE),
        text("left", 23, 38, 104, 700, LEFT, { letterSpacing: -0.03, lineHeight: 1 }),
        text("start", 60, 8, 15, 700, `${START} 시작`),
      ],
    },
    back: { background: "#ffffff", elements: [] },
  };
}

const DAY_MS = 86_400_000;

/** "12:34", "1:02:34" from an hour up, "3일" from a day up. Rounded up, so 0:00 is the start itself. */
export function countText(leftMs: number): string {
  if (leftMs > DAY_MS) return `${Math.ceil(leftMs / DAY_MS)}일`;
  const seconds = Math.max(0, Math.ceil(leftMs / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}

/** What a screen says about its 집회. */
export type HallWords = Pick<HallScreen, "title" | "start" | "eventName" | "spaceName">;
/** A 집회 to lay the design out with before the event has one. */
export const sampleHall = (eventName: string, spaceName: string): HallWords => ({ title: "저녁 집회", start: "19:30", eventName, spaceName });

/** What the variables say `leftMs` before the start. The editor asks for a time in the middle of the wait. */
export function hallValues(screen: HallWords, leftMs: number): DesignValues {
  return {
    "집회 이름": screen.title,
    "남은 시간": countText(leftMs),
    "시작 시각": screen.start,
    "행사 이름": screen.eventName,
    "조직 이름": screen.spaceName,
  };
}

/**
 * The design as the hall sees it. From the start on there is no time left to show: that text becomes the hours of
 * the 집회, and the line that said when it starts goes. A design without the time left keeps its start.
 */
export function hallSide(side: Side, screen: Pick<HallScreen, "title" | "start" | "end">, started: boolean): Side {
  const counts = side.elements.some((element) => element.type === "text" && element.text.includes(LEFT));
  const hours = [screen.start, screen.end].filter(Boolean).join("–");
  const elements = side.elements.flatMap((element): Element[] => {
    if (element.type !== "text") return [element];
    if (started && element.text.includes(LEFT)) return [calm({ ...element, text: hours, fit: true })];
    if (started && counts && element.text.includes(START)) return [];
    return [roomy(element, screen.title)];
  });
  return { ...side, elements };
}

/** The hours are not what the hall waits for: a third narrower than the count, on the side it is aligned to. */
function calm(element: TextElement): TextElement {
  const w = element.w * 0.68;
  const room = element.w - w;
  return { ...element, w, x: element.x + (element.align === "left" ? 0 : element.align === "right" ? room : room / 2) };
}

/** The picture behind everything, which the screen draws edge to edge whatever its shape. */
export function splitBackground(side: Side): { picture: ImageElement | null; side: Side } {
  const [first] = side.elements;
  const { widthMm, heightMm } = HALL_CARD;
  if (first?.type !== "image" || !first.src || first.fit !== "cover") return { picture: null, side };
  if (first.x > 0.5 || first.y > 0.5 || first.x + first.w < widthMm - 0.5 || first.y + first.h < heightMm - 0.5) return { picture: null, side };
  return { picture: first, side: { ...side, elements: side.elements.slice(1) } };
}

const MM_PER_PT = 25.4 / 72;

/** A long 집회 name takes more lines: the letters get smaller until the lines fit the box it was given. */
function roomy(element: TextElement, title: string): TextElement {
  if (element.fit || !element.text.includes(TITLE)) return element;
  const length = element.text.replace(TITLE, title).length;
  let size = element.size;
  const tall = () => Math.ceil((length * size * (1 + element.letterSpacing) * MM_PER_PT) / element.w) * size * element.lineHeight * MM_PER_PT;
  while (size > 8 && tall() > element.h) size -= 0.5;
  return size === element.size ? element : { ...element, size };
}
