import { eventById, spacesFor } from "./operatorStore";
import { permissionsFor } from "./taskStore";

type Failure = { status: number; code: string; extra?: { version?: number } };
type Stored = { template: unknown; version: number; updatedAt: string | null; updatedByDisplayName: string | null };

/** 명찰 템플릿 (#990), shaped like NameTagTemplateService: one per event, optimistic version, PARTICIPANT_READ. */
const templates = new Map<string, Stored>();

export function resetNameTagTemplateStore(): void {
  templates.clear();
}

function gate(eventId: string, actorId: string): Failure | null {
  const event = eventById(eventId);
  if (!event) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) {
    const role = spacesFor(actorId).find((space) => space.spaceId === event.spaceId)?.role;
    return role === "OWNER" || role === "ADMIN" ? null : perms;
  }
  return perms.effective.includes("PARTICIPANT_READ") ? null : { status: 403, code: "FORBIDDEN" };
}

export function readNameTagTemplate(eventId: string, actorId: string): Stored | Failure {
  return gate(eventId, actorId) ?? templates.get(eventId) ?? { template: null, version: 0, updatedAt: null, updatedByDisplayName: null };
}

export function writeNameTagTemplate(eventId: string, actorId: string, template: unknown, expectedVersion: unknown): Stored | Failure {
  const denied = gate(eventId, actorId);
  if (denied) return denied;
  if (typeof template !== "object" || template === null) return { status: 400, code: "VALIDATION_FAILED" };
  if (typeof expectedVersion !== "number") return { status: 400, code: "VALIDATION_FAILED" };
  const current = templates.get(eventId)?.version ?? 0;
  if (current !== expectedVersion) return { status: 409, code: "CONCURRENT_MODIFICATION", extra: { version: current } };
  const stored = { template, version: current + 1, updatedAt: new Date().toISOString(), updatedByDisplayName: "나" };
  templates.set(eventId, stored);
  return stored;
}
