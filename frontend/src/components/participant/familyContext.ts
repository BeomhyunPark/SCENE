import { createContext, useContext } from "react";
import type { FamilyMember } from "../../api/participantHome";
import { useParticipantFeed } from "./participantFeed";

/**
 * DEC-130 §5: one Kakao session covers every child of the account in the event (the "family"). Shared
 * things show once; each personal card or screen shows once per child under the child's name. A card
 * inside `EachMember` reads its own child: the query hooks take the id from `useMemberId()` and send it
 * as `?participantId=`. The signed-in person is `null`, so with one person (or for the session's own
 * person) the requests and cache keys are exactly the ones without a family.
 */
export const MemberContext = createContext<string | null>(null);

/** The family member a personal read is for, or null for the signed-in person. */
export function useMemberId(): string | null {
  return useContext(MemberContext);
}

/** The family when it has more than one person, else an empty list (nothing changes on screen). */
export function useFamily(): FamilyMember[] {
  const { home } = useParticipantFeed();
  const family = home?.family ?? [];
  return family.length > 1 ? family : [];
}

/** A query key with the member appended, so the base key (and its invalidation prefix) stays as it was. */
export function withMember<T extends readonly unknown[]>(key: T, memberId: string | null | undefined): readonly unknown[] {
  return memberId ? [...key, memberId] : key;
}
