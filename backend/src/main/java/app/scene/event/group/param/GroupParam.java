package app.scene.event.group.param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Mapper parameter for group reads and writes. Unused fields stay null. */
public final class GroupParam {

  private final UUID spaceId;
  private final UUID eventId;
  private UUID groupId;
  private String name;
  private int sortOrder;
  private UUID participantId;
  private List<UUID> participantIds;
  private boolean leader;
  private boolean deputy;
  private UUID logId;
  private UUID fromGroupId;
  private UUID toGroupId;
  private boolean leaderBefore;
  private boolean leaderAfter;
  private boolean deputyBefore;
  private boolean deputyAfter;
  private String cause;
  private UUID actorUserId;
  private Instant at;
  private UUID publicationId;
  private Instant since;
  private long boardVersion;
  private String snapshot;

  private GroupParam(UUID spaceId, UUID eventId) {
    this.spaceId = spaceId;
    this.eventId = eventId;
  }

  public static GroupParam of(UUID spaceId, UUID eventId) {
    return new GroupParam(spaceId, eventId);
  }

  public GroupParam group(UUID value) {
    this.groupId = value;
    return this;
  }

  public GroupParam name(String value) {
    this.name = value;
    return this;
  }

  public GroupParam sortOrder(int value) {
    this.sortOrder = value;
    return this;
  }

  public GroupParam participant(UUID value) {
    this.participantId = value;
    return this;
  }

  public GroupParam participants(List<UUID> value) {
    this.participantIds = value;
    return this;
  }

  /** 날마다 도착·귀가 (#1305): the start of today for a daily event, null otherwise. */
  public GroupParam since(Instant value) {
    this.since = value;
    return this;
  }

  public Instant getSince() {
    return since;
  }

  public GroupParam leader(boolean value) {
    this.leader = value;
    return this;
  }

  public GroupParam deputy(boolean value) {
    this.deputy = value;
    return this;
  }

  /** The deputy mark before and after, for a history row (false when the row is not about it). */
  public GroupParam deputyChange(boolean before, boolean after) {
    this.deputyBefore = before;
    this.deputyAfter = after;
    return this;
  }

  public GroupParam log(
      UUID id, UUID from, UUID to, boolean before, boolean after, String causeValue) {
    this.logId = id;
    this.fromGroupId = from;
    this.toGroupId = to;
    this.leaderBefore = before;
    this.leaderAfter = after;
    this.cause = causeValue;
    return this;
  }

  public GroupParam actor(UUID userId, Instant when) {
    this.actorUserId = userId;
    this.at = when;
    return this;
  }

  public GroupParam publication(UUID id, long version, String snapshotJson) {
    this.publicationId = id;
    this.boardVersion = version;
    this.snapshot = snapshotJson;
    return this;
  }

  public GroupParam at(Instant when) {
    this.at = when;
    return this;
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public UUID getGroupId() {
    return groupId;
  }

  public String getName() {
    return name;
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

  public boolean isLeader() {
    return leader;
  }

  public boolean isDeputy() {
    return deputy;
  }

  public boolean isDeputyBefore() {
    return deputyBefore;
  }

  public boolean isDeputyAfter() {
    return deputyAfter;
  }

  public UUID getLogId() {
    return logId;
  }

  public UUID getFromGroupId() {
    return fromGroupId;
  }

  public UUID getToGroupId() {
    return toGroupId;
  }

  public boolean isLeaderBefore() {
    return leaderBefore;
  }

  public boolean isLeaderAfter() {
    return leaderAfter;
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
