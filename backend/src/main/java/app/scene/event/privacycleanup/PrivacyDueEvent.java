package app.scene.event.privacycleanup;

import java.util.UUID;

/** An event whose retention day has come, or is {@link PrivacyRetention#WARN_DAYS} away. */
public record PrivacyDueEvent(UUID eventId, UUID spaceId) {}
