package app.scene.event.team;

import java.util.UUID;

/** One team of an event. */
public record TeamRow(UUID teamId, String name) {}
