import type { DesignDraft, DesignFacts, HandLetters } from "../api/eventDesignAi";
import { DESIGN_SAMPLES } from "./designDraftSamples";
import { eventById, spaceNameOf } from "./operatorStore";

/** AI 디자인 (DEC-190), shaped like EventDesignAi. No AI is called: the three samples come back in turn, one step per call. */
type Row = Omit<DesignDraft, "working"> & { sample: number; bigDates: boolean };
const drafts = new Map<string, Row[]>();
const KEEP = 12;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function resetDesignDraftStore(): void {
  drafts.clear();
}

const rows = (eventId: string) => drafts.get(eventId) ?? [];

export function designFacts(eventId: string): DesignFacts {
  const event = eventById(eventId)!;
  const [first, last] = [event.startDate ?? "", event.endDate ?? event.startDate ?? ""];
  const [m, d] = [Number(first.slice(5, 7)), Number(first.slice(8, 10))];
  const [lm, ld] = [Number(last.slice(5, 7)), Number(last.slice(8, 10))];
  const day = (date: string) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return {
    event: event.name,
    dates: !first ? "" : first === last ? `${m}.${d}` : m === lm ? `${m}.${d} – ${ld}` : `${m}.${d} – ${lm}.${ld}`,
    days: !first ? "" : first === last ? day(first) : `${day(first)} – ${day(last)}`,
    place: event.place ?? "",
    church: spaceNameOf(event.spaceId),
  };
}

function shown(row: Row): DesignDraft {
  const { draftId, title, verse, wish, portrait, landscape, banner, sign, cover, letters, wideLetters, chosen, createdAt } = row;
  return { draftId, title, verse, wish, portrait, landscape, banner, sign, cover, letters, wideLetters, working: false, chosen, createdAt };
}

export function listDesignDrafts(eventId: string) {
  return { facts: designFacts(eventId), drafts: rows(eventId).map(shown) };
}

function add(eventId: string, fresh: Row[]) {
  const all = [...fresh, ...rows(eventId)];
  drafts.set(eventId, all.filter((row, i) => i < KEEP || row.chosen));
}

export function startDesignDrafts(eventId: string, wish: string, theme: string, verse: string): void {
  const now = Date.now();
  add(
    eventId,
    DESIGN_SAMPLES.map((sample, i): Row => ({
      draftId: crypto.randomUUID(), title: theme || sample.title, verse, wish, portrait: false, landscape: false, banner: false, sign: false, cover: false, letters: null, wideLetters: null, chosen: false,
      createdAt: new Date(now).toISOString(), sample: i, bigDates: false,
    })),
  );
}

export function fixDesignDraft(eventId: string, from: string, wish: string): boolean {
  const before = findDesignDraft(eventId, from);
  if (!before?.letters) return false;
  add(eventId, [{ ...before, draftId: crypto.randomUUID(), wish, letters: null, wideLetters: null, chosen: false, createdAt: new Date().toISOString(), bigDates: before.bigDates || wish.includes("날짜") }]);
  return true;
}

export function findDesignDraft(eventId: string, draftId: string): Row | undefined {
  return rows(eventId).find((row) => row.draftId === draftId);
}

export function stepDesignDraft(row: Row, wide: boolean): DesignDraft {
  const sample = DESIGN_SAMPLES[row.sample];
  // 주제를 운영자가 적었으면 그 글을 첫 제목 자리에 한 줄로 놓는다.
  const titled = <T extends { slot: string; text: string }>(slots: T[]): T[] => {
    if (row.title === sample.title) return slots;
    const first = slots.findIndex((slot) => slot.slot === "title");
    return slots.flatMap((slot, i) => (slot.slot !== "title" ? [slot] : i === first ? [{ ...slot, text: row.title }] : []));
  };
  if (!row.portrait) row.portrait = true;
  else if (!row.letters)
    row.letters = { ...sample.letters, poster: titled(sample.letters.poster).map((slot) => (row.bigDates && slot.slot === "dates" ? { ...slot, size: slot.size * 1.5, y: slot.y + 30 } : slot)) };
  else if (wide && !(row.landscape && row.banner && row.sign)) [row.landscape, row.banner, row.sign, row.cover] = [true, true, true, sample.cover !== null];
  else if (wide && !row.wideLetters) row.wideLetters = { ...sample.wide, card: titled(sample.wide.card), tag: titled(sample.wide.tag), banner: titled(sample.wide.banner) };
  return shown(row);
}

/** 직접 고친 글자 자리. 가로 그림의 글자는 이미 있는 시안에서만 바뀐다. */
export function saveDesignLetters(row: Row, given: HandLetters): boolean {
  if (!row.letters) return false;
  row.letters = { ...row.letters, poster: given.poster, own: true };
  const { card, tag, banner } = given;
  if (row.wideLetters && card && tag && banner) row.wideLetters = { ...row.wideLetters, card, tag, banner, own: true };
  return true;
}

export function chooseDesignDraft(eventId: string, draftId: string): void {
  for (const row of rows(eventId)) row.chosen = row.draftId === draftId;
}

export const designDraftPicture = (row: Row, shape: "portrait" | "landscape" | "banner" | "sign" | "cover"): string => DESIGN_SAMPLES[row.sample][shape]!;
export const viewOfDesignDraft = shown;
