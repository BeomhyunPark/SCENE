package app.scene.event.task.param;

import app.scene.common.mybatis.PageParam;
import java.util.UUID;

/** Paged task list. The order clause is a server constant, never client text. */
public final class TaskListQuery {

  private final UUID spaceId;
  private final UUID eventId;
  private final PageParam page;
  private final UUID teamId;

  private TaskListQuery(UUID spaceId, UUID eventId, UUID teamId, PageParam page) {
    this.teamId = teamId;
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.page = page;
  }

  /** 팀 (#1273): {@code teamId} null is the 준비팀's tasks. */
  public static TaskListQuery of(UUID spaceId, UUID eventId, UUID teamId, PageParam page) {
    return new TaskListQuery(spaceId, eventId, teamId, page);
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public UUID getTeamId() {
    return teamId;
  }

  public PageParam getPage() {
    return page;
  }
}
