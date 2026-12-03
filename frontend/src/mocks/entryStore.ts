import { acceptingFormId, requireEventRead } from "./formStore";
import { eventById } from "./operatorStore";

/** Same alphabet as EntryCode (#555): 0, O, 1, I and L are left out. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export type EntryFailure = { status: number; code: string };

const codes = new Map<string, string>();

export function resetEntryStore(): void {
  codes.clear();
}

/** Same gate as EntryService.operator: the code is made on the first read and then stays. */
export function readEntry(eventId: string, actorId: string): { code: string } | EntryFailure {
  const gate = requireEventRead(eventId, actorId);
  if (gate) return gate;
  let code = codes.get(eventId);
  while (!code || [...codes.entries()].some(([other, stored]) => other !== eventId && stored === code)) {
    code = Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
  }
  codes.set(eventId, code);
  return { code };
}

/** EntryService.resolve without the miss limit. `formId` only while applications are open. */
export function resolveEntry(typed: string): { eventId: string; formId: string | null } | EntryFailure {
  const code = typed.trim().toUpperCase();
  const eventId = [...codes.entries()].find(([, stored]) => stored === code)?.[0];
  if (!eventId || !eventById(eventId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  return { eventId, formId: acceptingFormId(eventId) };
}
