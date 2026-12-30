package app.scene.event.ask;

import app.scene.common.permission.Permission;
import app.scene.event.feature.EventFeature;
import app.scene.event.lifecycle.EventProfile;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Set;
import java.util.UUID;

/**
 * Who asks and what they may read of the event now. {@code team} is the asker's team, null for the
 * 준비팀. {@code now} is the event's own clock.
 */
record AskAccess(
    UUID actorId,
    UUID eventId,
    UUID spaceId,
    EventProfile event,
    LocalDateTime now,
    Set<EventFeature> on,
    Set<Permission> holds,
    boolean spaceAdmin,
    UUID team) {

  boolean may(AskArea area) {
    if (team != null && !area.team) {
      return false;
    }
    return holds.contains(area.permission) || (area.spaceAdmin && spaceAdmin);
  }

  boolean on(AskArea area) {
    return area.feature == null || on.contains(area.feature);
  }

  boolean sees(AskArea area) {
    return on(area) && may(area);
  }

  LocalDate today() {
    return now.toLocalDate();
  }

  /** Stops with the one sentence that says why {@code area} cannot be answered. */
  void require(AskArea area) {
    if (!may(area)) {
      throw denied(area);
    }
    if (!on(area)) {
      throw new AskTold(area.word + " 기능이 꺼져 있어요.");
    }
  }

  static AskTold denied(AskArea area) {
    return new AskTold(AskWords.object(area.word) + " 볼 수 있는 권한이 없어요.");
  }
}
