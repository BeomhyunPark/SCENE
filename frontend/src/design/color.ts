/** `#rrggbb` 두 색을 섞는다. `k`가 1이면 `b`. */
export function mix(a: string, b: string, k: number): string {
  const [from, to] = [rgb(a), rgb(b)];
  return `#${from.map((v, i) => Math.round(v * (1 - k) + to[i] * k).toString(16).padStart(2, "0")).join("")}`;
}

export function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

/** WCAG 상대 휘도, 0(검정)~1(흰색). */
export function luminance([r, g, b]: readonly [number, number, number]): number {
  const part = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
}

export function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** `ground` 위에서 더 잘 읽히는 쪽. */
export function readable(ground: string, light = "#ffffff", dark = "#111111"): string {
  const under = luminance(rgb(ground));
  return contrast(luminance(rgb(light)), under) >= contrast(luminance(rgb(dark)), under) ? light : dark;
}

/** 흰 글씨가 놓일 바탕이 되도록, 밝은 색은 같은 색감으로 어둡게 한다. */
export function forWhite(color: string): string {
  for (let k = 0; k < 0.9; k += 0.05) {
    const deeper = mix(color, "#000000", k);
    if (contrast(luminance(rgb(deeper)), 1) >= 4) return deeper;
  }
  return "#1f1f1f";
}

type Seen = { dark: number; light: number };

/** 이 바탕에서 그 색 글자가 얼마나 또렷한가. 밝은 데와 어두운 데 가운데 나쁜 쪽. */
export const readsOn = ({ dark, light }: Seen) => (color: string) => Math.min(contrast(luminance(rgb(color)), dark), contrast(luminance(rgb(color)), light));

/** 작은 글씨까지 또렷한 대비와, 큰 글씨라도 이보다 낮으면 읽기 어려운 대비. */
const CLEAR = 4.5;
const LEAST = 3;

/** 안내 표지의 글자색. 이 디자인의 색 가운데 `middle`에서 잘 읽히는 것이고, 하나도 안 읽히면 뒤에 종이(`panel`)를 댄다. */
export function signColors({ paper, ink, color, onArt }: Record<"paper" | "ink" | "color" | "onArt", string>, middle: Seen): { name: string; text: string; panel: string | null } {
  const pick = (score: (one: string) => number, ...ours: string[]) => {
    const all = [...ours, "#ffffff", "#111111"];
    return all.find((one) => score(one) >= CLEAR) ?? all.sort((a, b) => score(b) - score(a))[0];
  };
  const here = readsOn(middle);
  const name = pick(here, color, onArt, ink);
  if (here(name) >= LEAST) return { name, text: pick(here, ink, onArt), panel: null };
  const sheet = luminance(rgb(paper));
  const onPaper = readsOn({ dark: sheet, light: sheet });
  return { name: pick(onPaper, color, ink), text: pick(onPaper, ink), panel: paper };
}
