import { apiRequest } from "./client";
import { ApiError } from "./errors";
import { parseTemplate, type Template } from "../nameTag/template";

/**
 * 명찰 템플릿 (#990, DEC-119 Follow-up, backend/docs/api.md "명찰 템플릿"). One template per event, saved with an
 * optimistic version: `expectedVersion` 0 is the first save; a stale one is `409 CONFLICT` with the current
 * `version`. The AI routes return drafts that already passed the server's template check; nothing is saved until
 * the operator presses 저장.
 */
export type StoredTemplate = { template: Template | null; version: number; updatedAt: string | null; updatedByDisplayName: string | null };

export function getNameTagTemplate(eventId: string, signal?: AbortSignal): Promise<StoredTemplate> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/name-tag-template`, { signal }).then(parseStored);
}

export function saveNameTagTemplate(eventId: string, template: Template, expectedVersion: number): Promise<StoredTemplate> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/name-tag-template`, {
    method: "PUT",
    body: { template, expectedVersion },
  }).then(parseStored);
}

function parseStored(value: unknown): StoredTemplate {
  const v = (typeof value === "object" && value !== null ? value : null) as Record<string, unknown> | null;
  if (!v || typeof v.version !== "number") throw new ApiError({ status: 200, code: "UNEXPECTED" });
  return {
    template: v.template === null || v.template === undefined ? null : parseTemplate(v.template),
    version: v.version,
    updatedAt: typeof v.updatedAt === "string" ? v.updatedAt : null,
    updatedByDisplayName: typeof v.updatedByDisplayName === "string" ? v.updatedByDisplayName : null,
  };
}

export type NameTagDraft = { name: string; template: Template; dropped: number };
export type AiPhoto = { mediaType: "image/jpeg" | "image/png" | "image/webp"; data: string };
type Card = { widthMm: number; heightMm: number };

export function getNameTagAiAvailable(signal?: AbortSignal): Promise<boolean> {
  return apiRequest<unknown>("/api/v1/operator/name-tag-ai", { signal }).then(
    (value) => typeof value === "object" && value !== null && (value as { available?: unknown }).available === true,
  );
}

/** "AI로 레퍼런스 따라 만들기": the front photo, then the back photo when there is one. */
export function draftFromReference(eventId: string, images: AiPhoto[], card: Card): Promise<NameTagDraft[]> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/name-tag-template/ai/reference`, {
    method: "POST",
    body: { images, card },
  }).then(parseDrafts);
}

/** "AI로 명찰 만들기": the theme and the phrase are optional. */
export function suggestDrafts(eventId: string, input: { theme: string; phrase: string }, card: Card): Promise<NameTagDraft[]> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/name-tag-template/ai/suggest`, {
    method: "POST",
    body: { theme: input.theme, phrase: input.phrase, card },
  }).then(parseDrafts);
}

function parseDrafts(value: unknown): NameTagDraft[] {
  const drafts = (value as { drafts?: unknown } | null)?.drafts;
  if (!Array.isArray(drafts)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
  return drafts.flatMap((raw) => {
    const d = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
    const template = parseTemplate(d.template);
    if (!template) return [];
    return [{ name: typeof d.name === "string" ? d.name : "", template, dropped: typeof d.dropped === "number" ? d.dropped : 0 }];
  });
}
