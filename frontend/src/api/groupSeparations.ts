import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 같은 조 피하기 (DEC-125, api.md "같은 조 피하기"): two participants that 자동 편성 keeps in different
 * groups. Only GROUP_SEPARATION_MANAGE (the event OWNER, or someone the OWNER granted it) reads or changes
 * them. No reason is sent or stored. Manual moves never look at them.
 */
export const SEPARATION_KEY = "GROUP_SEPARATION_MANAGE";

export type SeparationPerson = { participantId: string; name: string; groupId: string | null; groupName: string | null };

/** `together`: both are in the same group of the working copy now. */
export type Separation = { separationId: string; people: [SeparationPerson, SeparationPerson]; together: boolean };

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/group-separations`;

export function getSeparations(eventId: string, signal?: AbortSignal): Promise<Separation[]> {
  return apiRequest<unknown>(base(eventId), { signal }).then((value) => {
    const items = (value as { items?: unknown } | null)?.items;
    if (!Array.isArray(items)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
    return items.map(parseSeparation);
  });
}

export function addSeparation(eventId: string, participantIds: [string, string]): Promise<Separation> {
  return apiRequest<unknown>(base(eventId), { method: "POST", body: { participantIds } }).then(parseSeparation);
}

export function removeSeparation(eventId: string, separationId: string): Promise<void> {
  return apiRequest<unknown>(`${base(eventId)}/${separationId}`, { method: "DELETE" }).then(() => undefined);
}

function parseSeparation(value: unknown): Separation {
  const item = value as Partial<Separation> | null;
  if (
    typeof item !== "object" ||
    item === null ||
    typeof item.separationId !== "string" ||
    !Array.isArray(item.people) ||
    item.people.length !== 2 ||
    typeof item.together !== "boolean"
  ) {
    throw new ApiError({ status: 200, code: "UNEXPECTED" });
  }
  const people = item.people.map((person: Partial<SeparationPerson>) => {
    if (typeof person?.participantId !== "string" || typeof person.name !== "string") {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    return {
      participantId: person.participantId,
      name: person.name,
      groupId: typeof person.groupId === "string" ? person.groupId : null,
      groupName: typeof person.groupName === "string" ? person.groupName : null,
    };
  }) as [SeparationPerson, SeparationPerson];
  return { separationId: item.separationId, people, together: item.together };
}
