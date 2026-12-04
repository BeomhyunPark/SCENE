package app.scene.space.notification;

import java.time.Instant;
import java.util.UUID;

/** One organization notification as the list returns it. {@code readAt} null means unread. */
public record SpaceNotification(
    UUID notificationId,
    long seq,
    String kind,
    Target target,
    String title,
    String body,
    Instant createdAt,
    Instant readAt) {

  public record Target(String type, UUID id) {}
}
