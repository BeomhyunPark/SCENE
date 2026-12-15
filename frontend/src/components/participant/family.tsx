import type { ReactNode } from "react";
import { MemberContext, useFamily } from "./familyContext";
import { useParticipantFeed } from "./participantFeed";

/** DEC-130 §5: reads for `memberId` inside, with no name header (a screen opened for one child). */
export function ForMember({ memberId, children }: { memberId: string | null; children: ReactNode }) {
  return <MemberContext.Provider value={memberId}>{children}</MemberContext.Provider>;
}

/**
 * The children once per family member, each under a compact name header. With one person: the children
 * once, as they are.
 */
export function EachMember({ children }: { children: ReactNode }) {
  const family = useFamily();
  const { participantId } = useParticipantFeed();
  if (family.length === 0) return <>{children}</>;
  return (
    <>
      {family.map((member) => (
        <section key={member.participantId} className="participant-member" aria-label={member.name}>
          <h2 className="participant-member__name">{member.name}</h2>
          <ForMember memberId={member.participantId === participantId ? null : member.participantId}>{children}</ForMember>
        </section>
      ))}
    </>
  );
}
