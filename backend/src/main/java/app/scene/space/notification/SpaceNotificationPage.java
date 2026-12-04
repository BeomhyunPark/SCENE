package app.scene.space.notification;

import java.util.List;

/** {@code GET /api/v1/operator/spaces/{spaceId}/notifications}. Newest first. */
public record SpaceNotificationPage(
    List<SpaceNotification> items, int unreadCount, Long nextBefore) {}
