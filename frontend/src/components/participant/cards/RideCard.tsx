import { departureText } from "../../../api/participantRides";
import { EmptyNote, HomeCard } from "../HomeCard";
import { useParticipantFeed } from "../participantFeed";
import { useParticipantRidesQuery } from "../rideQuery";

/**
 * 내 차량 (DEC-118 §8·§10, api.md "차량" `GET /participant/rides`): the vehicle name, where to board and when it
 * leaves. The card shows only once a ride publication exists (`features.rides`) and before the arrival check-in
 * too (§9). `NOT_ELIGIBLE` has no card; someone without a vehicle sees one line.
 */
export function RideCard() {
  const { eventId } = useParticipantFeed();
  const query = useParticipantRidesQuery(eventId);
  const data = query.data;
  if (data?.status === "NOT_ELIGIBLE") return null;

  let body;
  if (!data) {
    body = <EmptyNote>{query.isError ? "차량을 불러오지 못했어요." : "불러오는 중이에요."}</EmptyNote>;
  } else if (!data.myRide) {
    body = <EmptyNote>{data.status === "UNASSIGNED" ? "배정된 차량이 없어요." : "차량이 정해지면 여기에 보여요."}</EmptyNote>;
  } else {
    const ride = data.myRide;
    const when = departureText(ride);
    body = (
      <>
        <p className="participant-card__event">{ride.name}</p>
        <dl className="participant-ride">
          {ride.meetingPoint ? (
            <div className="participant-ride__row">
              <dt>탑승 장소</dt>
              <dd>{ride.meetingPoint}</dd>
            </div>
          ) : null}
          {when ? (
            <div className="participant-ride__row">
              <dt>출발</dt>
              <dd>{when}</dd>
            </div>
          ) : null}
        </dl>
      </>
    );
  }
  return (
    <HomeCard title="내 차량" failed={query.isError && Boolean(data)}>
      {body}
    </HomeCard>
  );
}
