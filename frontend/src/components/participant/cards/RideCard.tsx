import { dateTimeText, departureText, type MyRide } from "../../../api/participantRides";
import { HeadcountLink } from "../HeadcountLink";
import { EmptyNote, HomeCard } from "../HomeCard";
import { useParticipantFeed } from "../participantFeed";
import { participantPath } from "../participantTabs";
import { useParticipantRidesQuery } from "../rideQuery";

/**
 * 내 차량 (DEC-118 §8·§10, api.md "차량" `GET /participant/rides`): the vehicle name, where to board and when it
 * leaves. The card shows only once a ride publication exists (`features.rides`) and before the arrival check-in
 * too (§9). `NOT_ELIGIBLE` has no card; someone without a vehicle sees one line.
 *
 * Flights (DEC-134) are in the same card, one block per ride in trip order: 편명, 출발 공항과 시각, 도착 공항과 시각 as
 * written on the ticket (each airport's own time). With rides both ways each block says 갈 때 or 올 때. The title
 * follows what the person has: 내 차량, 내 항공편, or 내 차량·항공편.
 *
 * The 담당 of the vehicle and a 조장 in it also get 인원 확인 with the numbers (DEC-176).
 */
export function RideCard() {
  const { eventId } = useParticipantFeed();
  const query = useParticipantRidesQuery(eventId);
  const data = query.data;
  if (data?.status === "NOT_ELIGIBLE") return null;

  const rides = data?.myRides ?? [];
  let body;
  if (!data) {
    body = <EmptyNote>{query.isError ? "차량을 불러오지 못했어요." : "불러오는 중이에요."}</EmptyNote>;
  } else if (rides.length === 0) {
    body = <EmptyNote>{data.status === "UNASSIGNED" ? "배정된 차량이 없어요." : "차량이 정해지면 여기에 보여요."}</EmptyNote>;
  } else {
    const bothWays = rides.some((ride) => ride.leg === "OUTBOUND") && rides.some((ride) => ride.leg === "RETURN");
    body = rides.map((ride, index) => <RideBlock key={`${ride.leg}-${ride.kind}-${index}`} eventId={eventId} ride={ride} leg={bothWays} />);
  }
  return (
    <HomeCard title={title(rides)} failed={query.isError && Boolean(data)}>
      {body}
    </HomeCard>
  );
}

function title(rides: MyRide[]): string {
  const flight = rides.some((ride) => ride.kind === "FLIGHT");
  const vehicle = rides.some((ride) => ride.kind === "VEHICLE");
  return flight && vehicle ? "내 차량·항공편" : flight ? "내 항공편" : "내 차량";
}

function RideBlock({ eventId, ride, leg }: { eventId: string; ride: MyRide; leg: boolean }) {
  const flight = ride.kind === "FLIGHT";
  const departure = departureText(ride);
  const arrival = dateTimeText(ride.arrivalDate, ride.arrivalTime);
  const rows = flight
    ? [
        ["출발", [ride.meetingPoint, departure].filter(Boolean).join(" · ")],
        ["도착", [ride.arrivalPoint, arrival].filter(Boolean).join(" · ")],
      ]
    : [
        ["탑승 장소", ride.meetingPoint ?? ""],
        ["출발", departure ?? ""],
      ];
  return (
    <div className="participant-ride__block">
      <p className="participant-card__event">
        {leg ? <span className="participant-ride__leg">{ride.leg === "RETURN" ? "올 때" : "갈 때"}</span> : null}
        {ride.name}
      </p>
      <dl className="participant-ride">
        {rows
          .filter(([, value]) => value.length > 0)
          .map(([label, value]) => (
            <div key={label} className="participant-ride__row">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {ride.headcount ? (
        <HeadcountLink to={participantPath(eventId, "home", "rides", ride.headcount.rideId, "headcount")} count={ride.headcount} name={ride.name} />
      ) : null}
    </div>
  );
}
