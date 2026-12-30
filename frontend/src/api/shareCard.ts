import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * What a messenger shows for the event's address (DEC-174): the event's name, one line with its days and
 * place, and the poster when there is one. The server writes the same words into the link preview.
 */
export type ShareCard = {
  title: string;
  description: string | null;
  /** The poster's id, new with every upload, or null. */
  posterId: string | null;
  /** May this operator put, change or take away the poster (`EVENT_UPDATE`). */
  canEdit: boolean;
};

/** base64 without the `data:` prefix, always JPEG. `card` is the 2:1 picture messengers show. */
export type PosterImages = { poster: string; card: string };

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/share-card`;

export function getShareCard(eventId: string, signal?: AbortSignal): Promise<ShareCard> {
  return apiRequest<unknown>(base(eventId), { signal }).then(parse);
}

export function putPoster(eventId: string, images: PosterImages): Promise<ShareCard> {
  return apiRequest<unknown>(`${base(eventId)}/poster`, { method: "PUT", body: images }).then(parse);
}

export function deletePoster(eventId: string): Promise<ShareCard> {
  return apiRequest<unknown>(`${base(eventId)}/poster`, { method: "DELETE" }).then(parse);
}

/** Public picture addresses. A new upload has a new id, so browsers and messengers keep each one. */
export function posterUrl(posterId: string): string {
  return `/api/v1/public/posters/${posterId}/poster.jpg`;
}

export function posterCardUrl(posterId: string): string {
  return `/api/v1/public/posters/${posterId}/card.jpg`;
}

function parse(value: unknown): ShareCard {
  const card = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  if (!card || typeof card.title !== "string") throw new ApiError({ status: 200, code: "UNEXPECTED" });
  return {
    title: card.title,
    description: typeof card.description === "string" ? card.description : null,
    posterId: typeof card.posterId === "string" ? card.posterId : null,
    canEdit: card.canEdit === true,
  };
}
