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
