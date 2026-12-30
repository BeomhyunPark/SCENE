import { eventPeriod } from "../components/apply/eventPeriod";
import { eventById } from "./operatorStore";

/** 공유 카드와 포스터 (DEC-174), shaped like ShareCardService. */
type Poster = { id: string; poster: string; card: string };
const posters = new Map<string, Poster>();

export function resetShareCardStore(): void {
  posters.clear();
}

export function posterIdOf(eventId: string): string | null {
  return posters.get(eventId)?.id ?? null;
}

export function savePoster(eventId: string, images: { poster: string; card: string }): void {
  posters.set(eventId, { id: crypto.randomUUID(), ...images });
}

export function removePoster(eventId: string): void {
  posters.delete(eventId);
}

export function posterImage(id: string, which: "poster" | "card"): string | null {
  return [...posters.values()].find((poster) => poster.id === id)?.[which] ?? null;
}

export function shareCardOf(eventId: string, canEdit: boolean) {
  const event = eventById(eventId)!;
  const period = eventPeriod(event.startDate ?? null, event.endDate ?? null, event.dates);
  return {
    title: event.name,
    description: [period, event.place].filter(Boolean).join(" · ") || null,
    posterId: posterIdOf(eventId),
    canEdit,
  };
}
