package app.scene.event.retrospective;

import java.util.UUID;

/** The retrospective of a finished event and that event (#1202). */
public record PastRetrospective(UUID eventId, String body) {}
