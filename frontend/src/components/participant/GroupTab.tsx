import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation, useParams, useSearchParams } from "react-router";
import { ParticipantGroup } from "../ParticipantGroup";
import { EachMember, ForMember } from "./family";
import { useFamily } from "./familyContext";
import { GroupMemberDetail } from "./GroupMemberDetail";
import { HeadcountScreen } from "./HeadcountScreen";
import { useParticipantFeed } from "./participantFeed";
import { participantPath } from "./participantTabs";

/**
 * 내 조 tab (`/participate/{eventId}/group`): the 내 조 view, and for a leader 조원 현황 with one member
 * opening at `group/members/{participantId}` (F3, DEC-083). The phone's back button returns to the list.
 */
export function GroupTab() {
  const feed = useParticipantFeed();
  const { eventId, name } = feed;
  const family = useFamily();
  const { pathname } = useLocation();
  // Coming from the home card (scrolled under the QR) or from a member, start at the top so the
  // leader sees 미도착 on the first screen.
  // "instant": the page has `scroll-behavior: smooth`, which would still show the old place while it moves.
  useEffect(() => {
    document.documentElement.scrollTo?.({ top: 0, behavior: "instant" });
  }, [pathname]);
  return (
    <div className="participant-tab">
      <Routes>
        <Route
          index
          element={
            family.length > 0 ? (
              // DEC-130 §5: each child's group under the child's name.
              <EachMember>
                <ParticipantGroup eventId={eventId} name="" serverOffsetMs={feed.poll.serverOffsetMs} />
              </EachMember>
            ) : (
              <ParticipantGroup eventId={eventId} name={name} serverOffsetMs={feed.poll.serverOffsetMs} />
            )
          }
        />
        <Route path="members/:participantId" element={<MemberRoute eventId={eventId} />} />
        <Route path="headcount" element={<HeadcountScreen of="group" />} />
        <Route path="*" element={<Navigate to={participantPath(eventId, "group")} replace />} />
      </Routes>
    </div>
  );
}

function MemberRoute({ eventId }: { eventId: string }) {
  const { participantId = "" } = useParams();
  // `?for=`: opened from a family member's 조원 현황 (DEC-130), read as that member.
  const [search] = useSearchParams();
  const memberId = search.get("for");
  return (
    <ForMember memberId={memberId}>
      <GroupMemberDetail key={participantId} eventId={eventId} participantId={participantId} />
    </ForMember>
  );
}
