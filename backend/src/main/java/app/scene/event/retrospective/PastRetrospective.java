package app.scene.event.retrospective;

import java.util.UUID;

/** The retrospective of a finished event, with that event and its name (#1202, #1359). */
public record PastRetrospective(UUID eventId, String eventName, String body) {}
