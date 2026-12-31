/**
 * 화면 색(sRGB)을 인쇄 색(CMYK)으로. 표는 `cmyk_table.py`가 만든 33x33x33x4 바이트이고, 잉크 합은 250%를 넘지 않는다
 * (국내 인쇄소가 뒷묻음을 막으려고 두는 기준).
 */
const N = 33;
export type Table = Uint8Array;

/** `rgba`의 점들을 `out`에 CMYK로 쓴다. 표의 여덟 점 사이를 섞는다. */
export function toCmyk(table: Table, rgba: Uint8ClampedArray | Uint8Array, out: Uint8Array): void {
  const step = (N - 1) / 255;
  let last = -1;
  for (let i = 0; i < out.length; i += 4) {
    const key = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
    if (key === last) {
      out[i] = out[i - 4];
      out[i + 1] = out[i - 3];
      out[i + 2] = out[i - 2];
      out[i + 3] = out[i - 1];
      continue;
    }
    last = key;
    const [r, g, b] = [rgba[i] * step, rgba[i + 1] * step, rgba[i + 2] * step];
    const [r0, g0, b0] = [Math.min(N - 2, r | 0), Math.min(N - 2, g | 0), Math.min(N - 2, b | 0)];
    const [fr, fg, fb] = [r - r0, g - g0, b - b0];
    const at = (r0 * N * N + g0 * N + b0) * 4;
    const [R, G] = [N * N * 4, N * 4];
    const w000 = (1 - fr) * (1 - fg) * (1 - fb);
    const w001 = (1 - fr) * (1 - fg) * fb;
    const w010 = (1 - fr) * fg * (1 - fb);
    const w011 = (1 - fr) * fg * fb;
    const w100 = fr * (1 - fg) * (1 - fb);
    const w101 = fr * (1 - fg) * fb;
    const w110 = fr * fg * (1 - fb);
    const w111 = fr * fg * fb;
    for (let c = 0; c < 4; c++) {
      const p = at + c;
      out[i + c] =
        w000 * table[p] + w001 * table[p + 4] + w010 * table[p + G] + w011 * table[p + G + 4] + w100 * table[p + R] + w101 * table[p + R + 4] + w110 * table[p + R + G] + w111 * table[p + R + G + 4] + 0.5;
    }
  }
}

export function inkOf(table: Table, rgb: number[]): number[] {
  const out = new Uint8Array(4);
  toCmyk(table, new Uint8Array([...rgb, 255]), out);
  return [...out].map((value) => value / 255);
}
