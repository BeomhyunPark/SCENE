import { Link } from "react-router";
import { HomeCard } from "../HomeCard";
import { useParticipantFeed } from "../participantFeed";
import { participantPath } from "../participantTabs";
import { useParticipantScheduleQuery } from "../scheduleQuery";
import { timeRange } from "../scheduleView";
import "../ChoiceScreen.css";

/** 선택 특강 (DEC-189): only while this person still has to pick. Once picked it is on the 일정 tab. */
export function ChoiceCard() {
  const { eventId } = useParticipantFeed();
  const { data } = useParticipantScheduleQuery(eventId);
  const items = data?.items.filter((item) => item.choice?.asked) ?? [];
  if (items.length === 0) return null;
  return items.map((item) => (
    <HomeCard key={item.itemId} title={item.title}>
      <div className="participant-choice__pick">
        <p className="participant-nownext__title">{[data?.days.find((entry) => entry.day === item.day)?.dayLabel, timeRange(item)].filter(Boolean).join(" ")}</p>
        <Link className="scene-button scene-button--primary scene-button--size-40" to={participantPath(eventId, "schedule", item.itemId)} aria-label={`${item.title} 고르기`}>
          <span className="scene-button__label">고르기</span>
        </Link>
      </div>
    </HomeCard>
  ));
}
