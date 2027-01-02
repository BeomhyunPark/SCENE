/** AI 디자인을 쓸 때 저장하는 책자 뒤표지 (DEC-190 §15, api.md "책자 표지"). */
export const BACK_KIND = "booklet-cover";
/** `poster`는 이어 그린 포스터, `design`은 지금 쓰는 디자인(글자까지), `back`은 뒤표지 그림(data URL). */
export type BookletBack = { poster: string; design: string; back: string };

export function readBookletBack(value: unknown): BookletBack | null {
  const given = value as Partial<BookletBack> | null;
  return typeof given?.poster === "string" && typeof given.design === "string" && typeof given.back === "string" ? { poster: given.poster, design: given.design, back: given.back } : null;
}
