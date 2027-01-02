import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * AI 디자인 (DEC-190, backend/docs/api.md "AI 디자인"). 시안마다 한 걸음씩 나아간다: `nextStep`을 부를 때마다 서버가 그림을
 * 그리거나 글자를 놓고, 만든 것은 답하기 전에 저장한다. 그래서 화면을 닫았다 열어도 이어서 만든다.
 */
export type SlotName = "title" | "event" | "dates" | "days" | "place" | "church" | "verse";
/** 글자 한 덩이의 자리. 모양마다 짧은 변이 1000이고, `y`는 글자 아랫선이다(세로쓰기는 첫 글자의 윗선). */
export type Slot = {
  slot: SlotName;
  text: string;
  x: number;
  y: number;
  size: number;
  font: string;
  weight: number;
  color: string;
  align: "left" | "center" | "right";
  tracking: number;
  rotate: number;
  vertical: boolean;
};
export type Palette = { paper: string; ink: string; color: string; onArt: string };
/** `own`은 운영자가 직접 고친 자리다. */
export type Letters = { font: string; palette: Palette; poster: Slot[]; own?: boolean };
/** `bannerColor`는 현수막 그림이 따로 없던 때의 시안에만 있다. */
export type WideLetters = { card: Slot[]; tag: Slot[]; banner: Slot[]; bannerColor?: string; bannerY: number; own?: boolean };

export type DesignFacts = { event: string; dates: string; days: string; place: string; church: string };
export type DesignDraft = {
  draftId: string;
  title: string;
  verse: string;
  wish: string;
  portrait: boolean;
  landscape: boolean;
  banner: boolean;
  sign: boolean;
  /** 펼친 책자 표지. 왼쪽 절반이 뒤표지다. */
  cover: boolean;
  letters: Letters | null;
  wideLetters: WideLetters | null;
  /** 다른 창이나 조금 전의 요청이 아직 만들고 있다. */
  working: boolean;
  chosen: boolean;
  createdAt: string;
};
export type DesignDrafts = { facts: DesignFacts; drafts: DesignDraft[] };

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/design-ai/drafts`;

export function getDesignAiAvailable(signal?: AbortSignal): Promise<boolean> {
  return apiRequest<unknown>("/api/v1/operator/design-ai", { signal }).then((value) => (value as { available?: unknown } | null)?.available === true);
}

export function getDesignDrafts(eventId: string, signal?: AbortSignal): Promise<DesignDrafts> {
  return apiRequest<unknown>(base(eventId), { signal }).then(parseDrafts);
}

export type DesignWish = { wish: string; theme: string; verse: string };

/** 시안 세 개를 새로 짠다. 그림은 아직 없다. */
export function startDesigns(eventId: string, wish: DesignWish): Promise<DesignDrafts> {
  return apiRequest<unknown>(base(eventId), { method: "POST", body: wish }).then(parseDrafts);
}

/** 수정하기: `from`을 고친 시안 하나를 더한다. */
export function fixDesign(eventId: string, from: string, wish: string): Promise<DesignDrafts> {
  return apiRequest<unknown>(base(eventId), { method: "POST", body: { from, wish } }).then(parseDrafts);
}

/** 시안을 한 걸음 더. `wide`면 포스터 다음의 가로 그림까지 간다. */
export function nextStep(eventId: string, draftId: string, wide: boolean): Promise<DesignDraft> {
  return apiRequest<unknown>(`${base(eventId)}/${draftId}/next`, { method: "POST", body: { wide } }).then(parseDraft);
}

/** 화면에서 재어 보니 글자가 어긋났을 때 한 번 더 놓게 한다. `picture`는 base64 JPEG. */
export function layAgain(eventId: string, draftId: string, wide: boolean, picture: string, notes: string[]): Promise<DesignDraft> {
  return apiRequest<unknown>(`${base(eventId)}/${draftId}/letters`, { method: "POST", body: { wide, picture, notes } }).then(parseDraft);
}

/** 직접 고친 글자를 저장한다. AI를 부르지 않는다. `card`·`tag`·`banner`는 가로 그림이 있는 시안에만 있다. */
export type HandLetters = { poster: Slot[]; card?: Slot[]; tag?: Slot[]; banner?: Slot[] };
export function saveLetters(eventId: string, draftId: string, letters: HandLetters): Promise<DesignDrafts> {
  return apiRequest<unknown>(`${base(eventId)}/${draftId}/letters`, { method: "PUT", body: letters }).then(parseDrafts);
}

export function chooseDesign(eventId: string, draftId: string): Promise<DesignDrafts> {
  return apiRequest<unknown>(`${base(eventId)}/${draftId}/chosen`, { method: "PUT" }).then(parseDrafts);
}

export function draftPicture(eventId: string, draftId: string, shape: "portrait" | "landscape" | "banner" | "sign" | "cover"): string {
  return `${base(eventId)}/${draftId}/${shape}.jpg`;
}

function parseDrafts(value: unknown): DesignDrafts {
  const given = value as Partial<DesignDrafts> | null;
  if (typeof given !== "object" || given === null || typeof given.facts?.event !== "string" || !Array.isArray(given.drafts)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
  return { facts: given.facts, drafts: given.drafts.map(parseDraft) };
}

function parseDraft(value: unknown): DesignDraft {
  const given = value as Partial<DesignDraft> | null;
  if (typeof given !== "object" || given === null || typeof given.draftId !== "string" || typeof given.title !== "string") throw new ApiError({ status: 200, code: "UNEXPECTED" });
  return {
    draftId: given.draftId,
    title: given.title,
    verse: given.verse ?? "",
    wish: given.wish ?? "",
    portrait: given.portrait === true,
    landscape: given.landscape === true,
    banner: given.banner === true,
    sign: given.sign === true,
    cover: given.cover === true,
    letters: given.letters ?? null,
    wideLetters: given.wideLetters ?? null,
    working: given.working === true,
    chosen: given.chosen === true,
    createdAt: given.createdAt ?? "",
  };
}
