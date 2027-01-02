import type { QueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { getEventDesign, saveEventDesign } from "../api/eventDesigns";
import { chooseDesign, type DesignDraft, type DesignFacts } from "../api/eventDesignAi";
import { getNameTagTemplate, saveNameTagTemplate } from "../api/nameTagTemplate";
import { queryKeys } from "../api/queryKeys";
import { putPoster } from "../api/shareCard";
import { BACK_KIND, readBookletBack, type BookletBack } from "../booklet/bookletBack";
import { HALL_KIND } from "../hallScreen/hallDesign";
import { parseTemplate, type Template } from "../nameTag/template";
import type { SignFrame } from "../signs/signDesigns";
import { FRAME_KIND, SETTINGS_KIND, defaultSettings, readSettings, readSignFrame, type SavedFrame, type SignSettings } from "../signs/signSettings";
import { base64Of } from "./compose";
import { hallOf, nameTagOf, untouched } from "./pieceTemplates";

/** 바꿀 그림들. 모두 화면이 그린 JPEG data URL이다. `back`은 책자 뒤표지. */
export type MadePieces = { poster: string; card: string; back: string; nameTag: Template; hall: Template; signColor: string; signFrame: SignFrame | null };
/** 운영자가 직접 꾸며 둔 것. 묻고 바꾼다. */
export type OwnPiece = "nameTag" | "hall" | "signs";
export const OWN_LABEL: Record<OwnPiece, string> = { nameTag: "명찰", hall: "큰 화면", signs: "안내 표지" };

type Saved = { nameTag: { template: Template | null; version: number }; hall: { document: Template | null; version: number }; signs: { document: SignSettings | null; version: number }; frame: { document: SavedFrame | null; version: number }; back: { document: BookletBack | null; version: number } };

/** 볼 권한이 없는 것은 비어 있는 것으로 본다. 저장할 때 막히면 그 이름을 알린다. */
const orEmpty = <T>(empty: T) => (error: unknown) => {
  if (isApiError(error, "FORBIDDEN")) return empty;
  throw error;
};

export async function readSaved(eventId: string): Promise<Saved> {
  const [nameTag, hall, signs, frame, back] = await Promise.all([
    getNameTagTemplate(eventId).catch(orEmpty({ template: null, version: 0 })),
    getEventDesign(eventId, HALL_KIND, parseTemplate).catch(orEmpty({ document: null, version: 0 })),
    getEventDesign(eventId, SETTINGS_KIND, readSettings).catch(orEmpty({ document: null, version: 0 })),
    getEventDesign(eventId, FRAME_KIND, readSignFrame).catch(orEmpty({ document: null, version: 0 })),
    getEventDesign(eventId, BACK_KIND, readBookletBack).catch(orEmpty({ document: null, version: 0 })),
  ]);
  return { nameTag, hall, signs, frame, back };
}

/** 이 디자인을 글자까지 가리키는 이름. 글자를 고치거나 날짜가 바뀌면 달라진다. */
export function designKey({ draftId, letters, wideLetters }: DesignDraft, facts: DesignFacts): string {
  let hash = 0;
  for (const letter of JSON.stringify([facts, letters, wideLetters])) hash = (Math.imul(hash, 31) + letter.codePointAt(0)!) | 0;
  return `${draftId}.${(hash >>> 0).toString(36)}`;
}

const PLAIN = { paper: "#ffffff", ink: "#111111", color: "#111111", onArt: "#ffffff" };

/** `inUse`: 지금 쓰는 시안의 표지 색. 그 색으로 둔 표지는 이 화면이 넣은 것이다. */
export function ownPieces(saved: Saved, inUse: string | null): OwnPiece[] {
  const own: OwnPiece[] = [];
  const { nameTag, hall, signs } = saved;
  if (nameTag.template && !untouched(nameTag.template, (art) => nameTagOf(art, PLAIN))) own.push("nameTag");
  if (hall.document && !untouched(hall.document, (art) => hallOf(art, "#ffffff", "#111111"))) own.push("hall");
  if (signs.document && !signsFollow(signs.document, inUse)) own.push("signs");
  return own;
}

/** 안내 표지는 고른 것이 없으면 이 행사의 포스터를 스스로 따라간다 (DEC-187). */
function signsFollow({ design, color, kinds }: SignSettings, inUse: string | null): boolean {
  return (design === null || design === "photo") && (color === null || color === inUse) && !Object.values(kinds).some((kind) => kind.custom);
}

/**
 * 이 디자인으로 바꾸기. 포스터가 가장 먼저다: 책자, 신청 화면, 카톡 카드가 그것을 읽는다. 하나가 안 되어도 나머지는 바꾸고, 안 된 것의
 * 이름을 돌려준다.
 */
export async function applyDesign(
  queryClient: QueryClient,
  eventId: string,
  draft: DesignDraft,
  facts: DesignFacts,
  pieces: MadePieces,
  { saved, keep, forChildren }: { saved: Saved; keep: readonly OwnPiece[]; forChildren: boolean },
): Promise<string[]> {
  const shared = await putPoster(eventId, { poster: base64Of(pieces.poster), card: base64Of(pieces.card) });
  queryClient.setQueryData(queryKeys.shareCard(eventId), shared);
  const failed: string[] = [];
  const save = async (piece: OwnPiece | "booklet", write: () => Promise<unknown>) => {
    if (piece !== "booklet" && keep.includes(piece)) return;
    try {
      await write();
    } catch {
      failed.push(piece === "booklet" ? "책자" : OWN_LABEL[piece]);
    }
  };
  await Promise.all([
    save("booklet", async () => {
      if (!shared.posterId) return;
      const back = { poster: shared.posterId, design: designKey(draft, facts), back: pieces.back };
      queryClient.setQueryData(queryKeys.eventDesign(eventId, BACK_KIND), await saveEventDesign(eventId, BACK_KIND, back, saved.back.version, readBookletBack));
    }),
    save("nameTag", async () => queryClient.setQueryData(queryKeys.nameTagTemplate(eventId), await saveNameTagTemplate(eventId, pieces.nameTag, saved.nameTag.version))),
    save("hall", async () => queryClient.setQueryData(queryKeys.eventDesign(eventId, HALL_KIND), await saveEventDesign(eventId, HALL_KIND, pieces.hall, saved.hall.version, parseTemplate))),
    save("signs", async () => {
      if (pieces.signFrame && shared.posterId) {
        const frame = { ...pieces.signFrame, poster: shared.posterId };
        queryClient.setQueryData(queryKeys.eventDesign(eventId, FRAME_KIND), await saveEventDesign(eventId, FRAME_KIND, frame, saved.frame.version, readSignFrame));
      }
      const { version } = saved.signs;
      const document = saved.signs.document ?? defaultSettings(forChildren);
      const kinds = Object.fromEntries(Object.entries(document.kinds).map(([kind, one]) => [kind, { ...one, custom: false }])) as SignSettings["kinds"];
      queryClient.setQueryData(queryKeys.eventDesign(eventId, SETTINGS_KIND), await saveEventDesign(eventId, SETTINGS_KIND, { ...document, design: "photo", color: pieces.signColor, each: false, kinds }, version, readSettings));
    }),
  ]);
  queryClient.setQueryData(queryKeys.designDrafts(eventId), await chooseDesign(eventId, draft.draftId));
  return failed;
}
