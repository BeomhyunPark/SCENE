import type { Palette } from "../api/eventDesignAi";
import { HALL_CARD } from "../hallScreen/hallDesign";
import type { Element, FontKey, Template, TextElement } from "../nameTag/template";
import { mix, readable } from "./color";

/**
 * AI 디자인이 명찰과 큰 화면이 되는 모양 (DEC-190). 두 화면의 편집기가 쓰는 템플릿 그대로라, 바꾼 뒤에도 그 화면에서 이어서 고칠 수
 * 있다. 제목 글씨는 그림에 함께 들어 있고, 사람마다 달라지는 글만 요소로 둔다.
 */
const PREFIX = "design-";

const text = (id: string, box: { x: number; y: number; w: number; h: number }, value: string, extra: Partial<TextElement>): TextElement => ({
  id: PREFIX + id, type: "text", ...box, text: value, font: "gothic", size: 12, weight: 700, color: "#111111", letterSpacing: 0, lineHeight: 1.2, align: "center", fit: false, ...extra,
});

const picture = (box: { w: number; h: number }, src: string): Element => ({ id: `${PREFIX}art`, type: "image", x: 0, y: 0, ...box, src, role: "background", fit: "cover", opacity: 1 });

export const TAG = { widthMm: 105, heightMm: 148, art: 66 } as const;

/** 행사 이름은 두 줄까지 들어간다. 1월 3일 전에 바꾼 명찰은 한 줄 높이(`EVENT_LINE`)다. */
const EVENT_LINES = { y: 130, h: 11 } as const;
const EVENT_LINE = { y: 132, h: 7 } as const;

/** 배경 그림에 주제가 함께 들어 있는가. 그 그림을 다른 글의 배경으로 깔면 글자끼리 겹친다. */
export const titleInArt = (template: Template) => template.front.elements.some((e) => e.id === `${PREFIX}art`);

/** A6 명찰: 위는 그림과 주제, 아래는 이름. 뒷면은 앱의 일정표다. */
export function nameTagOf(art: string, palette: Palette): Template {
  const { widthMm, heightMm } = TAG;
  const deep = mix(palette.color, palette.ink, 0.3);
  return {
    schema: 1,
    card: { widthMm, heightMm },
    front: {
      background: palette.paper,
      elements: [
        picture({ w: widthMm, h: TAG.art }, art),
        text("group", { x: 8, y: 75, w: widthMm - 16, h: 11 }, "{조 역할}", { size: 22, color: deep }),
        text("name", { x: 9, y: 88, w: widthMm - 18, h: 36 }, "{이름}", { size: 76, weight: 900, color: palette.ink, fit: true, letterSpacing: 0.02 }),
        text("event", { x: 8, ...EVENT_LINES, w: widthMm - 16 }, "{행사 이름}", { size: 11, weight: 400, color: palette.ink }),
      ],
    },
    back: {
      background: palette.paper,
      elements: [
        {
          id: `${PREFIX}timetable`, type: "timetable", x: 5, y: 5, w: widthMm - 10, h: heightMm - 10, size: 7, color: palette.ink, startHour: 7, endHour: 24,
          fill: mix(palette.color, "#ffffff", 0.84), headFill: palette.color, headColor: readable(palette.color), stroke: mix(palette.color, "#ffffff", 0.6),
        },
      ],
    },
  };
}

/** 집회장 큰 화면: 그림의 고요한 왼쪽에 집회 이름과 남은 시간. */
export function hallOf(art: string, paper: string, ink: string, font: FontKey = "gothic"): Template {
  const { widthMm, heightMm } = HALL_CARD;
  const line = (id: string, y: number, h: number, value: string, extra: Partial<TextElement>) => text(id, { x: 11, y, w: 92, h }, value, { color: ink, font, align: "left", ...extra });
  return {
    schema: 1,
    card: { widthMm, heightMm },
    front: {
      background: paper,
      elements: [
        picture({ w: widthMm, h: heightMm }, art),
        line("title", 14, 13, "{집회 이름}", { size: 26 }),
        line("left", 28, 34, "{남은 시간}", { size: 88, weight: 900, letterSpacing: -0.04, lineHeight: 1 }),
        line("start", 66, 8, "{시작 시각} 시작", { size: 15 }),
      ],
    },
    back: { background: "#ffffff", elements: [] },
  };
}

/** 전에 이 화면에서 넣은 그대로인가. 자리나 글을 손본 것은 운영자가 직접 꾸민 것이라 묻고 바꾼다. */
export function untouched(template: Template, make: (art: string) => Template): boolean {
  const shape = (one: Template) =>
    JSON.stringify([one.front, one.back].map((side) => side.elements.map((e) => [e.id, e.type, e.x, e.y, e.w, e.h, e.type === "text" ? [e.text, e.size, e.font] : null])));
  const made = make("");
  const before = { ...made, front: { ...made.front, elements: made.front.elements.map((e) => (e.id === `${PREFIX}event` ? { ...e, ...EVENT_LINE } : e)) } };
  return [made, before].some((one) => shape(one) === shape(template));
}
