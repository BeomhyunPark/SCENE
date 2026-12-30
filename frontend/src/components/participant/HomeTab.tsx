import { AttendanceCheckCard } from "./cards/AttendanceCheckCard";
import { ChoiceCard } from "./cards/ChoiceCard";
import { CheckInCard } from "./cards/CheckInCard";
import { EmergencyCard } from "./cards/EmergencyCard";
import { FamilyCheckInCard } from "./cards/FamilyCheckInCard";
import { EventHeadCard } from "./cards/EventHeadCard";
import { EachMember, ForMember } from "./family";
import { useFamily } from "./familyContext";
import { FeeCard } from "./cards/FeeCard";
import { GroupCard } from "./cards/GroupCard";
import { InstallHint } from "./InstallHint";
import { KeepsakeCard } from "./cards/KeepsakeCard";
import { LatestNoticesCard } from "./cards/LatestNoticesCard";
import { NowNextCard } from "./cards/NowNextCard";
import { RideCard } from "./cards/RideCard";
import { RoomCard } from "./cards/RoomCard";
import { SeatCard, SeatGate, useSeat } from "./cards/SeatCard";
import { SurveyCard } from "./cards/SurveyCard";
import { useParticipantFeed } from "./participantFeed";
import { useFamilySchedules } from "./scheduleQuery";

/**
 * The home cards in the contract's order (§1). An area that is off has no card, and so is 도착 QR when
 * 체크인 is off and 설문 when 설문·회고 is off (#1028). Only an explicit `false` hides them: when `home`
 * failed (`features` is null) the arrival QR must still show at the desk. Each card reads its
 * own path and fails on its own. A new card goes in its own file under `cards/` and one line here.
 * There is no 다음 식사 card: meal order is out of the January scope (user decision 2026-11-20), so
 * `features.mealOrder` and `updates.mealOrder` are ignored even if the server sends them.
 */
export function HomeTab() {
  const { eventId, features, home, participantId } = useParticipantFeed();
  const waiting = Object.keys(home?.seats ?? {}).length > 0;
  const seat = useSeat();
  const family = useFamily();
  const asked = useFamilySchedules(eventId, features?.schedule === true).some(({ items }) => items.some((item) => item.choice?.asked));
  const ended = home?.event.status === "ENDED" || home?.event.status === "ARCHIVED";
  const seated = family.some((member) => !home?.seats[member.participantId]);
  if (family.length > 0) {
    // DEC-130 §5: a guardian's children. Shared cards once, then each child's own cards under the name.
    return (
      <div className="participant-home">
        <InstallHint />
        <EventHeadCard />
        {/* Not EachMember: a child who is not asked has no name header either (DEC-180). */}
        {family.map((member) => (
          <ForMember key={member.participantId} memberId={member.participantId === participantId ? null : member.participantId}>
            <AttendanceCheckCard name={member.name} />
          </ForMember>
        ))}
        {features?.wrapup === false ? null : <SurveyCard />}
        {features?.schedule && !ended ? <NowNextCard /> : null}
        {features?.notices ? <LatestNoticesCard /> : null}
        {/* DEC-135: one 도착 QR for the whole family; each child's own QR opens from its line. */}
        {ended || features?.checkin === false ? null : <FamilyCheckInCard />}
        {/* DEC-184: one per child when each has a group on it, else one for the family. */}
        {ended && !features?.groups && seated ? <KeepsakeCard /> : null}
        {features?.rides || features?.fees || features?.groups || features?.rooms || waiting || asked ? (
          <EachMember>
            <SeatGate>
              {asked ? <ChoiceCard /> : null}
              {features?.rides ? <RideCard /> : null}
              {features?.fees ? <FeeCard /> : null}
              {ended && features?.groups ? <KeepsakeCard /> : null}
              {features?.groups ? <GroupCard /> : null}
              {features?.rooms ? <RoomCard /> : null}
            </SeatGate>
          </EachMember>
        ) : null}
        <EmergencyCard />
      </div>
    );
  }
  return (
    <div className="participant-home">
      <InstallHint />
      <EventHeadCard />
      {/* DEC-158: a person waiting for a seat sees 내 자리 first, in place of their own cards. */}
      <SeatCard />
      <AttendanceCheckCard />
      {/* DEC-116: after the event, the open survey comes first. */}
      {features?.wrapup === false ? null : <SurveyCard />}
      {features?.schedule ? <ChoiceCard /> : null}
      {features?.schedule && !ended ? <NowNextCard /> : null}
      {features?.notices ? <LatestNoticesCard /> : null}
      {seat ? null : (
        <>
          {features?.rides ? <RideCard /> : null}
          {features?.fees ? <FeeCard /> : null}
          {/* DEC-184: after the event the picture to keep takes the QR's place. */}
          {ended ? <KeepsakeCard /> : features?.checkin === false ? null : <CheckInCard />}
          {features?.groups ? <GroupCard /> : null}
          {features?.rooms ? <RoomCard /> : null}
        </>
      )}
      {/* DEC-160: last, shown only when the operator saved a line. */}
      <EmergencyCard />
    </div>
  );
}
