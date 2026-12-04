package app.scene.space.notification;

import java.time.Instant;
import java.util.UUID;

/** One {@code space_notifications} row for a list. Not sent as is. */
public record SpaceNotificationRow(
    UUID id,
    long seq,
    String kind,
    String targetType,
    UUID targetId,
    String title,
    String body,
    Instant createdAt,
    Instant readAt) {

  SpaceNotification toItem() {
    return new SpaceNotification(
        id,
        seq,
        kind,
        new SpaceNotification.Target(targetType, targetId),
        title,
        body,
        createdAt,
        readAt);
  }
}
