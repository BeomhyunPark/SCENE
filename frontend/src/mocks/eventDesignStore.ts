import { requireEventRead } from "./formStore";
import { writeGate } from "./scheduleStore";

type Failure = { status: number; code: string; extra?: { version?: number } };
type Stored = { document: unknown; version: number };

/** 행사 디자인 (DEC-186), shaped like EventDesignService: one per event and kind, optimistic version. */
const designs = new Map<string, Stored>();
const KINDS = ["hall-screen"];
const NOT_FOUND: Failure = { status: 404, code: "RESOURCE_NOT_FOUND" };

export function resetEventDesignStore(): void {
  designs.clear();
}

export function designVersion(eventId: string, kind: string): number {
  return designs.get(`${eventId}/${kind}`)?.version ?? 0;
}

export function readEventDesign(eventId: string, kind: string, actorId: string): Stored | Failure {
  const denied = requireEventRead(eventId, actorId);
  if (denied) return denied as Failure;
  if (!KINDS.includes(kind)) return NOT_FOUND;
  return designs.get(`${eventId}/${kind}`) ?? { document: null, version: 0 };
}

export function writeEventDesign(eventId: string, kind: string, actorId: string, document: unknown, expectedVersion: unknown): Stored | Failure {
  const denied = writeGate(eventId, actorId);
  if (denied) return denied as Failure;
  if (!KINDS.includes(kind)) return NOT_FOUND;
  if (typeof document !== "object" || document === null || typeof expectedVersion !== "number") return { status: 400, code: "VALIDATION_FAILED" };
  const version = designVersion(eventId, kind);
  if (version !== expectedVersion) return { status: 409, code: "CONCURRENT_MODIFICATION", extra: { version } };
  const stored = { document, version: version + 1 };
  designs.set(`${eventId}/${kind}`, stored);
  return stored;
}
