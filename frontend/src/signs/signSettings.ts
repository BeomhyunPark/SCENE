import type { ArrowWay, Template } from "../nameTag/template";
import { DESIGNS, SIGN, type DesignKey, type SignFrame, type SignKind } from "./signDesigns";

/**
 * 안내 표지에서 고른 것 (DEC-187, backend/docs/api.md "안내 표지"). 디자인과 색은 네 종류가 같이 쓰고, 종이 크기와 명단은
 * 종류마다 다르다. 방·차량·조와 이름은 저장하지 않고 인쇄할 때마다 공개본에서 읽는다.
 */
export type SignSize = "a4" | "a5" | "tent";
/** `custom`: 직접 꾸민 것(`sign-*`)을 쓴다. */
export type KindSettings = { roster: boolean; size: SignSize; custom: boolean };
/** `added`: 일정표에 없어 직접 적은 곳. */
export type PlaceSetting = { name: string; way: ArrowWay | "none"; added: boolean };
export type SignSettings = {
  design: DesignKey | null;
  color: string | null;
  each: boolean;
  kinds: Record<SignKind, KindSettings>;
  places: PlaceSetting[];
};

export const SETTINGS_KIND = "signs";
/** AI 디자인을 고를 때 함께 저장하는 테두리. `poster`는 그때의 포스터이고, 포스터를 바꾸면 쓰지 않는다. */
export const FRAME_KIND = "sign-frame";
export type SavedFrame = SignFrame & { poster: string };
export const KINDS: readonly SignKind[] = ["room", "ride", "group", "place"];
export const PLACES_MAX = 60;
export const templateKind = (kind: SignKind) => `sign-${kind}`;

/** 아이 행사는 문 앞에 이름이 붙지 않게 시작한다. */
export function defaultSettings(children: boolean): SignSettings {
  return {
    design: null,
    color: null,
    each: false,
    kinds: {
      room: { roster: !children, size: "a4", custom: false },
      ride: { roster: false, size: "a4", custom: false },
      group: { roster: false, size: "tent", custom: false },
      place: { roster: false, size: "a4", custom: false },
    },
    places: [],
  };
}

/** 저장된 값. 이 화면이 모르는 모양이면 null이고, 처음 상태로 시작한다. */
export function readSettings(value: unknown): SignSettings | null {
  const given = value as Partial<SignSettings> | null;
  if (typeof given !== "object" || given === null || typeof given.kinds !== "object" || given.kinds === null || !Array.isArray(given.places)) return null;
  if (!KINDS.every((kind) => typeof given.kinds?.[kind]?.size === "string")) return null;
  return {
    design: DESIGNS.includes(given.design as DesignKey) ? (given.design as DesignKey) : null,
    color: typeof given.color === "string" ? given.color : null,
    each: given.each === true,
    kinds: given.kinds,
    places: given.places,
  };
}

export function readSignTemplate(value: unknown): Template | null {
  const given = value as Partial<Template> | null;
  return given?.schema === 1 && given.card?.widthMm === SIGN.widthMm && Array.isArray(given.front?.elements) && !!given.back ? (given as Template) : null;
}

export function readSignFrame(value: unknown): SavedFrame | null {
  const given = value as Partial<SavedFrame> | null;
  return typeof given?.art === "string" && typeof given.poster === "string" && typeof given.name === "string" && typeof given.text === "string" ? { ...(given as SavedFrame), panel: given.panel ?? null } : null;
}
