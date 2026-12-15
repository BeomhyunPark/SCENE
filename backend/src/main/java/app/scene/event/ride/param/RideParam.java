package app.scene.event.ride.param;

import java.time.Instant;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/** Mapper parameter for ride reads and writes. Unused fields stay null. */
public final class RideParam {

  private final UUID spaceId;
  private final UUID eventId;
  private String leg;
  private String kind;
  private UUID rideId;
  private String name;
  private String meetingPoint;
  private Integer departureDay;
  private LocalTime departureTime;
  private String arrivalPoint;
  private Integer arrivalDay;
  private LocalTime arrivalTime;
  private Integer capacity;
  private String driverNote;
  private int sortOrder;
  private UUID participantId;
  private List<UUID> participantIds;
  private UUID logId;
  private UUID fromRideId;
  private UUID toRideId;
  private String cause;
  private UUID actorUserId;
  private Instant at;
  private UUID publicationId;
  private long boardVersion;
  private String snapshot;

  private RideParam(UUID spaceId, UUID eventId) {
    this.spaceId = spaceId;
    this.eventId = eventId;
  }

  public static RideParam of(UUID spaceId, UUID eventId) {
    return new RideParam(spaceId, eventId);
  }

  /** Narrows reads and writes to one board lane (DEC-134). */
  public RideParam lane(String legValue, String kindValue) {
    this.leg = legValue;
    this.kind = kindValue;
    return this;
  }

  /** Arrival airport, day and time of a flight. */
  public RideParam arrival(String point, Integer day, LocalTime time) {
    this.arrivalPoint = point;
    this.arrivalDay = day;
    this.arrivalTime = time;
    return this;
  }

  public RideParam ride(UUID value) {
    this.rideId = value;
    return this;
  }

  /** Name, meeting point, departure, capacity and driver note of a vehicle. */
  public RideParam values(
      String nameValue,
      String point,
      Integer day,
      LocalTime time,
      Integer capacityValue,
      String note) {
    this.name = nameValue;
    this.meetingPoint = point;
    this.departureDay = day;
    this.departureTime = time;
    this.capacity = capacityValue;
    this.driverNote = note;
    return this;
  }

  public RideParam name(String value) {
    this.name = value;
    return this;
  }

  public RideParam sortOrder(int value) {
    this.sortOrder = value;
    return this;
  }

  public RideParam participant(UUID value) {
    this.participantId = value;
    return this;
  }

  public RideParam participants(List<UUID> value) {
    this.participantIds = value;
    return this;
  }

  public RideParam log(UUID id, UUID from, UUID to, String causeValue) {
    this.logId = id;
    this.fromRideId = from;
    this.toRideId = to;
    this.cause = causeValue;
    return this;
  }

  public RideParam actor(UUID userId, Instant when) {
    this.actorUserId = userId;
    this.at = when;
    return this;
  }

  public RideParam publication(UUID id, long version, String snapshotJson) {
    this.publicationId = id;
    this.boardVersion = version;
    this.snapshot = snapshotJson;
    return this;
  }

  public RideParam at(Instant when) {
    this.at = when;
    return this;
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public String getLeg() {
    return leg;
  }

  public String getKind() {
    return kind;
  }

  public String getArrivalPoint() {
    return arrivalPoint;
  }

  public Integer getArrivalDay() {
    return arrivalDay;
  }

  public LocalTime getArrivalTime() {
    return arrivalTime;
  }

  public UUID getRideId() {
    return rideId;
  }

  public String getName() {
    return name;
  }

  public String getMeetingPoint() {
    return meetingPoint;
  }

  public Integer getDepartureDay() {
    return departureDay;
  }

  public LocalTime getDepartureTime() {
    return departureTime;
  }

  public Integer getCapacity() {
    return capacity;
  }

  public String getDriverNote() {
    return driverNote;
  }

  public int getSortOrder() {
    return sortOrder;
  }

  public UUID getParticipantId() {
    return participantId;
  }

  public List<UUID> getParticipantIds() {
    return participantIds;
  }

  public UUID getLogId() {
    return logId;
  }

  public UUID getFromRideId() {
    return fromRideId;
  }

  public UUID getToRideId() {
    return toRideId;
  }

  public String getCause() {
    return cause;
  }

  public UUID getActorUserId() {
    return actorUserId;
  }

  public Instant getAt() {
    return at;
  }

  public UUID getPublicationId() {
    return publicationId;
  }

  public long getBoardVersion() {
    return boardVersion;
  }

  public String getSnapshot() {
    return snapshot;
  }
}
