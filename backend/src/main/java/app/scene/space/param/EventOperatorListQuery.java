package app.scene.space.param;

import app.scene.common.mybatis.PageParam;
import java.util.UUID;

/** Paged operator list. The order clause is built in the repository. */
public final class EventOperatorListQuery {

  private final UUID spaceId;
  private final UUID eventId;
  private final PageParam page;
  private final UUID teamId;

  private EventOperatorListQuery(UUID spaceId, UUID eventId, PageParam page, UUID teamId) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.page = page;
    this.teamId = teamId;
  }

  public static EventOperatorListQuery of(UUID spaceId, UUID eventId, PageParam page) {
    return new EventOperatorListQuery(spaceId, eventId, page, null);
  }

  /** 팀 (#1273): only the STAFF of {@code teamId}. */
  public static EventOperatorListQuery ofTeam(
      UUID spaceId, UUID eventId, PageParam page, UUID teamId) {
    return new EventOperatorListQuery(spaceId, eventId, page, teamId);
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public PageParam getPage() {
    return page;
  }

  public UUID getTeamId() {
    return teamId;
  }
}
