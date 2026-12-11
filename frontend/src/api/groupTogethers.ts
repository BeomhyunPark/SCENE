import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 꼭 같은 조 (DEC-126 §11, api.md "꼭 같은 조"): two participants that 자동 편성 always puts in one group.
 * Not secret: every operator with GROUP_WRITE reads and changes them. No reason is sent or stored. Manual moves
 * never look at them.
 */

export type TogetherPerson = { participantId: string; name: string; groupId: string | null; groupName: string | null };

/** `together`: both are in the same group of the working copy now. */
export type Together = { togetherId: string; people: [TogetherPerson, TogetherPerson]; together: boolean };

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/group-togethers`;

export function getTogethers(eventId: string, signal?: AbortSignal): Promise<Together[]> {
  return apiRequest<unknown>(base(eventId), { signal }).then((value) => {
    const items = (value as { items?: unknown } | null)?.items;
    if (!Array.isArray(items)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
    return items.map(parseTogether);
  });
}

export function addTogether(eventId: string, participantIds: [string, string]): Promise<Together> {
  return apiRequest<unknown>(base(eventId), { method: "POST", body: { participantIds } }).then(parseTogether);
}

export function removeTogether(eventId: string, togetherId: string): Promise<void> {
  return apiRequest<unknown>(`${base(eventId)}/${togetherId}`, { method: "DELETE" }).then(() => undefined);
}

function parseTogether(value: unknown): Together {
  const item = value as Partial<Together> | null;
  if (
    typeof item !== "object" ||
    item === null ||
    typeof item.togetherId !== "string" ||
    !Array.isArray(item.people) ||
    item.people.length !== 2 ||
    typeof item.together !== "boolean"
  ) {
    throw new ApiError({ status: 200, code: "UNEXPECTED" });
  }
  const people = item.people.map((person: Partial<TogetherPerson>) => {
    if (typeof person?.participantId !== "string" || typeof person.name !== "string") {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    return {
      participantId: person.participantId,
      name: person.name,
      groupId: typeof person.groupId === "string" ? person.groupId : null,
      groupName: typeof person.groupName === "string" ? person.groupName : null,
    };
  }) as [TogetherPerson, TogetherPerson];
  return { togetherId: item.togetherId, people, together: item.together };
}
