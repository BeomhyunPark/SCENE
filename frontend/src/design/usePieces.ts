import { useQuery } from "@tanstack/react-query";
import type { DesignDraft, DesignFacts } from "../api/eventDesignAi";
import { coverArt, type CoverArt } from "../booklet/coverArt";
import type { Template } from "../nameTag/template";
import type { SignFrame } from "../signs/signDesigns";
import { bookletBack } from "./bookletBack";
import { forWhite, readsOn, signColors } from "./color";
import { canvasOf, cover, draw, drawHall, groundOf, jpegUrl, laidOut, type Design } from "./compose";
import { hallOf, nameTagOf } from "./pieceTemplates";
import { openDesign, posterReady, wideReady } from "./useDesignMaker";

/** 신청 화면·책자·안내 표지가 읽는 포스터(긴 변 1,600)와 메신저 카드의 크기. PR 1500의 포스터와 같다. */
const POSTER_WIDTH = 1131;
const CARD_WIDTH = 1200;

/** 세로 그림만 있으면 되는 것들. */
export type UprightPieces = { poster: string; cover: CoverArt; signColor: string };
/** 가로 그림이 있어야 하는 것들. */
export type WidePieces = { card: string; nameTag: Template; hall: Template; banner: string; signFrame: SignFrame | null };

const keyOf = (draft: DesignDraft, facts: DesignFacts) => [draft.draftId, JSON.stringify([facts, draft.letters, draft.landscape, draft.banner, draft.sign, draft.cover, draft.wideLetters])];

/** 같은 시안에 가로 그림이 더해지는 동안 보던 포스터를 지우지 않는다. */
const sameDraft =
  (draftId: string | undefined) =>
  <T>(before: T | undefined, query: { queryKey: readonly unknown[] } | undefined): T | undefined =>
    query?.queryKey[1] === draftId ? before : undefined;

/** 그림과 글꼴까지 받아 그릴 준비가 된 시안. */
export function useOpenDesign(eventId: string, draft: DesignDraft, facts: DesignFacts) {
  return useQuery({
    queryKey: ["design-open", ...keyOf(draft, facts)],
    queryFn: () => openDesign(eventId, draft, facts),
    enabled: posterReady(draft),
    placeholderData: sameDraft(draft.draftId),
    staleTime: Infinity,
    gcTime: 60_000,
    retry: 1,
  });
}

export function useUprightPieces(design: Design | undefined) {
  return useQuery({
    queryKey: ["design-upright", ...(design ? keyOf(design.draft, design.facts) : [])],
    queryFn: () => uprightPieces(design!),
    enabled: !!design,
    placeholderData: sameDraft(design?.draft.draftId),
    staleTime: Infinity,
    gcTime: 60_000,
    retry: false,
  });
}

export function useWidePieces(design: Design | undefined) {
  return useQuery({
    queryKey: ["design-wide", ...(design ? keyOf(design.draft, design.facts) : [])],
    queryFn: () => Promise.resolve(widePieces(design!)),
    enabled: !!design && wideReady(design.draft) && !!design.pictures.landscape,
    staleTime: Infinity,
    gcTime: 60_000,
    retry: false,
  });
}

export async function uprightPieces(design: Design): Promise<UprightPieces> {
  const poster = jpegUrl(draw(design, "poster", POSTER_WIDTH), 0.86);
  return { poster, cover: await coverArt(poster, bookletBack(design.pictures)), signColor: forWhite(design.draft.letters!.palette.color) };
}

export function widePieces(design: Design): WidePieces {
  const { palette, font } = design.draft.letters!;
  const hall = drawHall(design, 1600);
  // 집회 이름과 남은 시간이 놓이는 왼쪽 위의 밝기로 글자색을 고른다.
  const under = groundOf(hall, { w: 1778, h: 1000 })({ x0: 110, x1: 1000, y0: 140, y1: 820 });
  const score = readsOn(under);
  const ink = [palette.onArt, palette.ink, "#ffffff", "#111111"].sort((a, b) => score(b) - score(a))[0];
  return {
    card: jpegUrl(draw(design, "card", CARD_WIDTH), 0.86),
    nameTag: nameTagOf(jpegUrl(draw(design, "tag", 1240), 0.86), palette),
    hall: hallOf(jpegUrl(hall, 0.84), palette.color, ink, font === "song" || font === "batang" || font === "hahm" ? "myeongjo" : font === "poster" || font === "block" ? "display" : "gothic"),
    banner: jpegUrl(draw(design, "banner", 2400, laidOut(design, "banner")), 0.86),
    signFrame: signFrameOf(design),
  };
}

const SIGN_WIDTH = 1536;

/** 안내 표지의 테두리 (DEC-190 §14). 글자가 놓이는 가운데(가로 50~247mm, 세로 37~166mm)의 밝기로 글자색을 고른다. */
export function signFrameOf({ draft, pictures }: Pick<Design, "draft" | "pictures">): SignFrame | null {
  if (!pictures.sign) return null;
  const { canvas, context } = canvasOf(SIGN_WIDTH, (SIGN_WIDTH * 210) / 297);
  cover(context, pictures.sign, canvas.width, canvas.height);
  const middle = groundOf(canvas, { w: 1414, h: 1000 })({ x0: 238, x1: 1176, y0: 176, y1: 790 });
  return { art: jpegUrl(canvas, 0.84), ...signColors(draft.letters!.palette, middle) };
}
