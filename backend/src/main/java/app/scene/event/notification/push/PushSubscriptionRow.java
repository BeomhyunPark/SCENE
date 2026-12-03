package app.scene.event.notification.push;

import java.util.UUID;

/** One browser to push to. */
public record PushSubscriptionRow(UUID id, String endpoint, String p256dh, String auth) {}
