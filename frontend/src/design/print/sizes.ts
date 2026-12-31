import type { Shape } from "../layout";

/**
 * 국내 인쇄 업체들의 접수 안내에서 겹치는 값 (2026-12-31에 찾아봄, docs/product/print-shops.md).
 * 현수막은 여백 없이 실제 크기 그대로, 포스터는 사방 2mm를 더해 받는다.
 */
export type PrintShape = Extract<Shape, "poster" | "banner">;
export type PaperSize = { label: string; width: number; height: number };
export const PAPER: Record<PrintShape, { sizes: PaperSize[]; bleed: number; dots: number }> = {
  banner: { sizes: [{ label: "500×90cm", width: 5000, height: 900 }, { label: "600×90cm", width: 6000, height: 900 }], bleed: 0, dots: 150 },
  poster: { sizes: [{ label: "A4", width: 210, height: 297 }, { label: "A3", width: 297, height: 420 }, { label: "A2", width: 420, height: 594 }], bleed: 2, dots: 300 },
};
/** PDF 한 변은 14,400pt(508cm)까지라 더 긴 현수막은 10분의 1로만 낸다. */
export const tooLong = (size: PaperSize) => size.width > 5080;
