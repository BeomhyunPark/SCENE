import { eventById } from "./operatorStore";
import { permissionsFor } from "./taskStore";

type Failure = { status: number; code: string; extra?: { version?: number } };
type Stored = { document: unknown; version: number };

/** 행사 디자인 저장 (DEC-186), shaped like EventDesignService: one document per event and kind, optimistic version. */
const designs = new Map<string, Stored>();
const KINDS: Record<string, { read: "EVENT_READ" | "PARTICIPANT_READ"; write: "SCHEDULE_WRITE" | "PARTICIPANT_READ" }> = {
  "hall-screen": { read: "EVENT_READ", write: "SCHEDULE_WRITE" },
  ...Object.fromEntries(["signs", "sign-room", "sign-ride", "sign-group", "sign-place", "sign-frame", "booklet-cover"].map((kind) => [kind, { read: "PARTICIPANT_READ", write: "PARTICIPANT_READ" }])),
};

export function resetEventDesignStore(): void {
  designs.clear();
}

function gate(eventId: string, kind: string, actorId: string, way: "read" | "write"): Failure | null {
  const event = eventById(eventId);
  if (!event || !KINDS[kind]) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) return perms;
  if (!perms.effective.includes(KINDS[kind][way])) return { status: 403, code: "FORBIDDEN" };
  return way === "write" && event.lifecycleStatus === "ARCHIVED" ? { status: 409, code: "EVENT_ARCHIVED" } : null;
}

export function designVersion(eventId: string, kind: string): number {
  return designs.get(`${eventId}:${kind}`)?.version ?? 0;
}

export function readEventDesign(eventId: string, kind: string, actorId: string): Stored | Failure {
  return gate(eventId, kind, actorId, "read") ?? designs.get(`${eventId}:${kind}`) ?? { document: null, version: 0 };
}

export function writeEventDesign(eventId: string, kind: string, actorId: string, document: unknown, expectedVersion: unknown): Stored | Failure {
  const denied = gate(eventId, kind, actorId, "write");
  if (denied) return denied;
  if (typeof document !== "object" || document === null || typeof expectedVersion !== "number") return { status: 400, code: "VALIDATION_FAILED" };
  const key = `${eventId}:${kind}`;
  const current = designVersion(eventId, kind);
  if (current !== expectedVersion) return { status: 409, code: "CONCURRENT_MODIFICATION", extra: { version: current } };
  const stored = { document, version: current + 1 };
  designs.set(key, stored);
  return stored;
}
